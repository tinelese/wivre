package biz

import (
	"context"
	"fmt"

	"github.com/Masterminds/semver/v3"

	"github.com/tinelese/wivre/internal/build"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/release"
)

// Version retrieves the system version from system settings.
// Returns empty string if not set.
func (s *SystemService) Version(ctx context.Context) (string, error) {
	value, err := s.getSystemValue(ctx, SystemKeyVersion)
	if err != nil {
		if ent.IsNotFound(err) {
			return "", nil
		}

		return "", fmt.Errorf("failed to get system version: %w", err)
	}

	return value, nil
}

// SetVersion sets the system version.
func (s *SystemService) SetVersion(ctx context.Context, version string) error {
	return s.setSystemValue(ctx, SystemKeyVersion, version)
}

// CheckForUpdate reports the connected gateway, which can be remote.
func (s *SystemService) CheckForUpdate(ctx context.Context, includeBeta bool) (*release.Result, error) {
	return release.Check(ctx, build.Version, includeBeta)
}

// CompareVersions preserves migration ordering for beta9, beta10 and beta.10.
func CompareVersions(a, b string) (int, error) { return release.CompareVersions(a, b) }

// ParseVersion is also used by the data migrator, including on old Wivre builds.
func ParseVersion(version string) (*semver.Version, error) { return release.ParseVersion(version) }
