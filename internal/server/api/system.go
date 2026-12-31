package api

import (
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/netip"
	"os"
	"strings"
	"sync/atomic"
	"time"

	"github.com/gin-gonic/gin"
	"go.uber.org/fx"

	"github.com/tinelese/wivre/internal/build"
	"github.com/tinelese/wivre/internal/log"
	"github.com/tinelese/wivre/internal/server/assets"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/internal/server/gc"
)

type SystemHandlersParams struct {
	fx.In

	SystemService *biz.SystemService
	GCWorker      *gc.Worker
}

func NewSystemHandlers(params SystemHandlersParams) *SystemHandlers {
	return &SystemHandlers{
		SystemService: params.SystemService,
		GCWorker:      params.GCWorker,
	}
}

type SystemHandlers struct {
	desktopBrowser atomic.Bool
	SystemService  *biz.SystemService
	GCWorker       *gc.Worker
}

// SystemStatusResponse 系统状态响应.
type SystemStatusResponse struct {
	SetupCodeRequired bool `json:"setupCodeRequired,omitempty"`
	IsInitialized     bool `json:"isInitialized"`
	DesktopBrowser    bool `json:"desktopBrowser,omitempty"`
}

// HealthResponse 健康检查响应.
type HealthResponse struct {
	Status    string     `json:"status"`
	Timestamp time.Time  `json:"timestamp"`
	Version   string     `json:"version"`
	Build     build.Info `json:"build"`
	Uptime    string     `json:"uptime"`
}

// InitializeSystemRequest 系统初始化请求.
type InitializeSystemRequest struct {
	SetupCode      string `json:"setupCode"`
	OwnerEmail     string `json:"ownerEmail"     binding:"required,email"`
	OwnerPassword  string `json:"ownerPassword"  binding:"required,min=6"`
	OwnerFirstName string `json:"ownerFirstName" binding:"required"`
	OwnerLastName  string `json:"ownerLastName"  binding:"required"`
	BrandName      string `json:"brandName"      binding:"required"`
	PreferLanguage string `json:"preferLanguage,omitempty"`
}

// InitializeSystemResponse 系统初始化响应.
type InitializeSystemResponse struct {
	Success bool   `json:"success"`
	Message string `json:"message"`
}

type WebhookDebugResponse struct {
	Method  string              `json:"method"`
	Path    string              `json:"path"`
	Query   map[string][]string `json:"query"`
	Headers map[string][]string `json:"headers"`
	Body    json.RawMessage     `json:"body"`
}

// EnableDesktopBrowser announces a tray action after the native owner has
// signed in. This presentation hint does not grant any rights.
func (h *SystemHandlers) EnableDesktopBrowser() {
	h.desktopBrowser.Store(true)
}

func (h *SystemHandlers) showDesktopBrowser(remoteAddr string) bool {
	peer, err := netip.ParseAddrPort(remoteAddr)
	return err == nil && peer.Addr().IsLoopback() && h.desktopBrowser.Load()
}

// GetSystemStatus returns the system initialization status.
func (h *SystemHandlers) GetSystemStatus(c *gin.Context) {
	isInitialized, err := h.SystemService.IsInitialized(c.Request.Context())
	if err != nil {
		log.Error(c.Request.Context(), "Failed to check system status", log.Cause(err))
		JSONError(c, http.StatusInternalServerError, errors.New("Failed to check system status"))
		return
	}

	_, guarded := os.LookupEnv("WIVRE_SETUP_CODE")
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, SystemStatusResponse{
		SetupCodeRequired: !isInitialized && guarded,
		IsInitialized:     isInitialized,
		DesktopBrowser:    isInitialized && h.showDesktopBrowser(c.Request.RemoteAddr),
	})
}

type WivreMetadataResponse struct {
	Product                   string          `json:"product"`
	InstanceID                string          `json:"instanceId"`
	ManagementProtocolVersion int             `json:"managementProtocolVersion"`
	Version                   string          `json:"version"`
	Capabilities              map[string]bool `json:"capabilities"`
}

// WivreMetadata lets native clients confirm product and protocol compatibility without user data.
func (h *SystemHandlers) WivreMetadata(c *gin.Context) {
	instanceID, err := h.SystemService.InstanceID(c.Request.Context())
	if err != nil {
		log.Error(c.Request.Context(), "Failed to read gateway identity", log.Cause(err))
		JSONError(c, http.StatusInternalServerError, errors.New("Failed to read gateway identity"))
		return
	}
	c.Header("Cache-Control", "no-store, max-age=0")
	c.Header("Pragma", "no-cache")
	c.JSON(http.StatusOK, WivreMetadataResponse{
		Product:                   "wivre",
		InstanceID:                instanceID,
		ManagementProtocolVersion: 1,
		Version:                   build.Version,
		Capabilities:              map[string]bool{"channels": true, "usage": true, "plugins": true, "systemSettings": true},
	})
}

// Health returns the application health status and build information.
func (h *SystemHandlers) Health(c *gin.Context) {
	buildInfo := build.GetBuildInfo()

	c.JSON(http.StatusOK, HealthResponse{
		Status:    "healthy",
		Timestamp: time.Now(),
		Version:   build.Version,
		Build:     buildInfo,
		Uptime:    buildInfo.Uptime,
	})
}

// WebhookEcho echos inbound webhook requests for validation.
func (h *SystemHandlers) WebhookEcho(c *gin.Context) {
	bodyBytes, err := io.ReadAll(io.LimitReader(c.Request.Body, 1<<20))
	if err != nil {
		JSONError(c, http.StatusBadRequest, errors.New("failed to read request body"))
		return
	}

	resp := WebhookDebugResponse{
		Method:  c.Request.Method,
		Path:    c.Request.URL.Path,
		Query:   c.Request.URL.Query(),
		Headers: c.Request.Header,
		Body:    json.RawMessage(bodyBytes),
	}

	log.Info(c.Request.Context(), "received webhook debug request",
		log.String("method", resp.Method),
		log.String("path", resp.Path),
		log.Any("query", resp.Query),
		log.Any("headers", resp.Headers),
		log.Any("body", resp.Body),
	)

	c.Header("Content-Type", "application/json")
	c.Status(http.StatusOK)
	_ = json.NewEncoder(c.Writer).Encode(resp)
}

// InitializeSystem initializes the system with owner credentials.
func (h *SystemHandlers) InitializeSystem(c *gin.Context) {
	var req InitializeSystemRequest

	err := c.ShouldBindJSON(&req)
	if err != nil {
		c.JSON(http.StatusBadRequest, InitializeSystemResponse{
			Success: false,
			Message: "Invalid request format",
		})

		return
	}

	// Check if system is already initialized
	isInitialized, err := h.SystemService.IsInitialized(c.Request.Context())
	if err != nil {
		JSONError(c, http.StatusInternalServerError, errors.New("Failed to check initialization status"))
		return
	}

	if isInitialized {
		c.JSON(http.StatusBadRequest, InitializeSystemResponse{
			Success: false,
			Message: "System is already initialized",
		})

		return
	}

	// Public one-click deployments can require proof of access to the
	// deployment settings before creating the first owner. Never store
	// this value with the user or include it in a response.
	if expected, guarded := os.LookupEnv("WIVRE_SETUP_CODE"); guarded {
		expected = strings.TrimSpace(expected)
		if expected == "" || subtle.ConstantTimeCompare([]byte(req.SetupCode), []byte(expected)) != 1 {
			c.JSON(http.StatusForbidden, InitializeSystemResponse{
				Success: false,
				Message: "Invalid setup code",
			})
			return
		}
	}

	err = h.SystemService.Initialize(c.Request.Context(), &biz.InitializeSystemParams{
		OwnerEmail:     req.OwnerEmail,
		OwnerPassword:  req.OwnerPassword,
		OwnerFirstName: req.OwnerFirstName,
		OwnerLastName:  req.OwnerLastName,
		BrandName:      req.BrandName,
		PreferLanguage: req.PreferLanguage,
	})
	if err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, InitializeSystemResponse{
			Success: false,
			Message: fmt.Sprintf("Failed to initialize system: %v", err),
		})

		return
	}

	c.JSON(http.StatusOK, InitializeSystemResponse{
		Success: true,
		Message: "System initialized successfully",
	})
}

// GetFavicon returns the system brand logo as favicon.
func (h *SystemHandlers) GetFavicon(c *gin.Context) {
	ctx := c.Request.Context()

	brandLogo, err := h.SystemService.BrandLogo(ctx)
	if err != nil {
		log.Error(ctx, "Failed to get brand logo", log.Cause(err))
	}

	// 如果没有设置品牌标识，返回默认 favicon
	if brandLogo == "" {
		defaultFaviconData, err := assets.Favicon.ReadFile("favicon.ico")
		if err != nil {
			JSONError(c, http.StatusInternalServerError, errors.New("Failed to read default favicon"))
			return
		}

		c.Header("Content-Type", "image/x-icon")
		c.Header("Cache-Control", "public, max-age=3600")
		c.Data(http.StatusOK, "image/x-icon", defaultFaviconData)

		return
	}

	// 解析 base64 编码的图片数据
	// 假设格式为 "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA..."
	if !strings.HasPrefix(brandLogo, "data:") {
		JSONError(c, http.StatusBadRequest, errors.New("Invalid brand logo format"))
		return
	}

	// 提取 MIME 类型和 base64 数据
	parts := strings.Split(brandLogo, ",")
	if len(parts) != 2 {
		JSONError(c, http.StatusBadRequest, errors.New("Invalid brand logo format"))
		return
	}

	// 提取 MIME 类型
	headerPart := parts[0] // "data:image/png;base64"
	mimeStart := strings.Index(headerPart, ":")

	mimeEnd := strings.Index(headerPart, ";")
	if mimeStart == -1 || mimeEnd == -1 {
		JSONError(c, http.StatusBadRequest, errors.New("Invalid brand logo format"))
		return
	}

	mimeType := headerPart[mimeStart+1 : mimeEnd]

	// 解码 base64 数据
	imageData, err := base64.StdEncoding.DecodeString(parts[1])
	if err != nil {
		JSONError(c, http.StatusBadRequest, errors.New("Failed to decode brand logo"))
		return
	}

	// 设置响应头
	c.Header("Content-Type", mimeType)
	c.Header("Cache-Control", "public, max-age=3600") // 缓存 1 小时
	c.Header("Content-Length", fmt.Sprintf("%d", len(imageData)))

	// 返回图片数据
	c.Data(http.StatusOK, mimeType, imageData)
}
