// Package loopbacktls manages the per-workspace identity of the desktop gateway.
// Only the public trust anchor is intended for use by clients.
package loopbacktls

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"github.com/tinelese/wivre/internal/pkg/xfile"
)

const (
	Port         = 18443
	CAFile       = "wivre-ca.pem"
	identityFile = "server.pem"
	renewBefore  = 30 * 24 * time.Hour
)

// Listen reserves an IPv4 loopback socket before creating any files. The
// workspace's HTTP port or a different instance may already own the default.
func Listen(ctx context.Context, dataDir string) (net.Listener, tls.Certificate, error) {
	return listen(ctx, dataDir, Port)
}

func listen(ctx context.Context, dataDir string, port int) (net.Listener, tls.Certificate, error) {
	var lc net.ListenConfig
	ln, err := lc.Listen(ctx, "tcp4", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)))
	if err != nil && port != 0 && ctx.Err() == nil {
		ln, err = lc.Listen(ctx, "tcp4", "127.0.0.1:0")
	}
	if err != nil {
		return nil, tls.Certificate{}, err
	}
	cert, err := load(dataDir, time.Now())
	if err != nil {
		_ = ln.Close()
		return nil, tls.Certificate{}, err
	}
	return ln, cert, nil
}

func load(dataDir string, now time.Time) (tls.Certificate, error) {
	dir := filepath.Join(dataDir, "tls")
	if err := os.Mkdir(dir, 0o700); err != nil && !errors.Is(err, os.ErrExist) {
		return tls.Certificate{}, err
	}
	info, err := os.Lstat(dir)
	if err != nil || !info.IsDir() {
		return tls.Certificate{}, errors.New("desktop TLS directory is unavailable or linked")
	}
	if err := os.Chmod(dir, 0o700); err != nil {
		return tls.Certificate{}, err
	}
	for _, name := range []string{identityFile, CAFile} {
		info, err := os.Lstat(filepath.Join(dir, name))
		if !errors.Is(err, os.ErrNotExist) && (err != nil || !info.Mode().IsRegular() || info.Size() > 32<<10) {
			return tls.Certificate{}, fmt.Errorf("unsafe desktop TLS file %s", name)
		}
	}
	privatePath := filepath.Join(dir, identityFile)
	data, err := xfile.ReadPrivate(privatePath, 32<<10)
	fresh := errors.Is(err, os.ErrNotExist)
	if err != nil && !fresh {
		return tls.Certificate{}, err
	}
	var pair tls.Certificate
	var ca *x509.Certificate
	if !fresh {
		pair, ca, err = parse(data)
		if err != nil {
			return tls.Certificate{}, fmt.Errorf("invalid desktop TLS identity: %w", err)
		}
		fresh = !pair.Leaf.NotAfter.After(now.Add(renewBefore))
	}
	if fresh {
		data, err = generate(now)
		if err != nil {
			return tls.Certificate{}, err
		}
		pair, ca, err = parse(data)
		if err != nil {
			return tls.Certificate{}, err
		}
	}
	roots := x509.NewCertPool()
	roots.AddCert(ca)
	if _, err := pair.Leaf.Verify(x509.VerifyOptions{Roots: roots, CurrentTime: now, DNSName: "127.0.0.1"}); err != nil {
		return tls.Certificate{}, err
	}
	if fresh {
		if err := replace(privatePath, data); err != nil {
			return tls.Certificate{}, err
		}
	}
	// The private file is authoritative. A restart after an interrupted
	// rotation repairs the public file without generating another issuer.
	publicPath := filepath.Join(dir, CAFile)
	public := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: ca.Raw})
	if current, err := os.ReadFile(publicPath); err != nil || !bytes.Equal(public, current) {
		if err := replace(publicPath, public); err != nil {
			return tls.Certificate{}, err
		}
	}
	return pair, nil
}

func parse(data []byte) (tls.Certificate, *x509.Certificate, error) {
	pair, err := tls.X509KeyPair(data, data)
	if err != nil {
		return tls.Certificate{}, nil, err
	}
	if len(pair.Certificate) != 2 {
		return tls.Certificate{}, nil, errors.New("expected a server and an issuer certificate")
	}
	leaf, err := x509.ParseCertificate(pair.Certificate[0])
	if err != nil {
		return tls.Certificate{}, nil, err
	}
	ca, err := x509.ParseCertificate(pair.Certificate[1])
	if err != nil {
		return tls.Certificate{}, nil, err
	}
	if leaf.IsCA || !ca.IsCA || !ca.MaxPathLenZero || ca.CheckSignatureFrom(ca) != nil ||
		!ca.PermittedDNSDomainsCritical || len(ca.PermittedDNSDomains) != 1 || ca.PermittedDNSDomains[0] != "localhost" ||
		len(ca.PermittedIPRanges) != 1 || ca.PermittedIPRanges[0].String() != "127.0.0.1/32" ||
		len(leaf.DNSNames) != 1 || len(leaf.IPAddresses) != 1 ||
		leaf.CheckSignatureFrom(ca) != nil || leaf.VerifyHostname("localhost") != nil ||
		leaf.VerifyHostname("127.0.0.1") != nil {
		return tls.Certificate{}, nil, errors.New("invalid loopback certificate chain")
	}
	pair.Leaf = leaf
	pair.Certificate = pair.Certificate[:1:1]
	return pair, ca, nil
}

// An independent key signs the leaf and is discarded immediately. Even a
// copied server key cannot issue more certificates trusted by the client.
func generate(now time.Time) ([]byte, error) {
	signingKey, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	leafKey, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	loopback := net.IPv4(127, 0, 0, 1).To4()
	ca := &x509.Certificate{
		Subject:   pkix.Name{CommonName: "Wivre desktop loopback CA"},
		NotBefore: now.Add(-5 * time.Minute), NotAfter: now.AddDate(2, 0, 0),
		IsCA: true, BasicConstraintsValid: true, MaxPathLenZero: true,
		KeyUsage:                    x509.KeyUsageCertSign,
		ExtKeyUsage:                 []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		PermittedDNSDomainsCritical: true, PermittedDNSDomains: []string{"localhost"},
		PermittedIPRanges: []*net.IPNet{{IP: loopback, Mask: net.CIDRMask(32, 32)}},
	}
	rootDER, err := x509.CreateCertificate(rand.Reader, ca, ca, &signingKey.PublicKey, signingKey)
	if err != nil {
		return nil, err
	}
	ca, err = x509.ParseCertificate(rootDER)
	if err != nil {
		return nil, err
	}
	leaf := &x509.Certificate{
		Subject:   pkix.Name{CommonName: "Wivre desktop"},
		NotBefore: ca.NotBefore, NotAfter: now.AddDate(1, 0, 0),
		BasicConstraintsValid: true, KeyUsage: x509.KeyUsageDigitalSignature,
		ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		DNSNames:    []string{"localhost"}, IPAddresses: []net.IP{loopback},
	}
	leafDER, err := x509.CreateCertificate(rand.Reader, leaf, ca, &leafKey.PublicKey, signingKey)
	if err != nil {
		return nil, err
	}
	key, err := x509.MarshalPKCS8PrivateKey(leafKey)
	if err != nil {
		return nil, err
	}
	var out bytes.Buffer
	for _, block := range []pem.Block{{Type: "CERTIFICATE", Bytes: leafDER}, {Type: "CERTIFICATE", Bytes: rootDER}, {Type: "PRIVATE KEY", Bytes: key}} {
		if err := pem.Encode(&out, &block); err != nil {
			return nil, err
		}
	}
	return out.Bytes(), nil
}

// Use the same explicit per-user ACL as other private desktop files. Stage
// beside the destination so renewal never exposes a partially written PEM.
func replace(path string, data []byte) error {
	temp := filepath.Join(filepath.Dir(path), ".wivre-tls-"+rand.Text())
	if err := xfile.WritePrivate(temp, data); err != nil {
		return err
	}
	defer os.Remove(temp)
	return os.Rename(temp, path)
}
