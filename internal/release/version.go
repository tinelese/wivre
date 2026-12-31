package release

import (
	"fmt"
	"strings"

	"github.com/Masterminds/semver/v3"
)

// IsNewerVersion compares two semantic versions and returns true if latest is newer than current.
// Versions are expected to be in format "vX.Y.Z" or "X.Y.Z".
func IsNewerVersion(current, latest string) bool {
	result, err := CompareVersions(latest, current)
	if err != nil {
		return false
	}

	return result > 0
}

// CompareVersions compares two version strings and reports whether a is less than,
// equal to, or greater than b, returning -1, 0, or 1 respectively.
// Versions are expected to be in format "vX.Y.Z" or "X.Y.Z", optionally with a
// prerelease suffix. An error is returned when either version cannot be parsed.
func CompareVersions(a, b string) (int, error) {
	vA, err := ParseVersion(a)
	if err != nil {
		return 0, err
	}

	vB, err := ParseVersion(b)
	if err != nil {
		return 0, err
	}

	return compareVersions(vA, vB), nil
}

// ParseVersion parses a version string in the format "vX.Y.Z" or "X.Y.Z".
func ParseVersion(version string) (*semver.Version, error) {
	v, err := semver.NewVersion(version)
	if err != nil {
		return nil, fmt.Errorf("failed to parse version %q: %w", version, err)
	}

	return v, nil
}

// compareVersions compares the release numbers first and falls back to
// comparePrerelease, which understands prerelease identifiers such as "beta10"
// that glue a name to a counter without a dot separator.
func compareVersions(a, b *semver.Version) int {
	if result := compareUint64(a.Major(), b.Major()); result != 0 {
		return result
	}

	if result := compareUint64(a.Minor(), b.Minor()); result != 0 {
		return result
	}

	if result := compareUint64(a.Patch(), b.Patch()); result != 0 {
		return result
	}

	return comparePrerelease(a.Prerelease(), b.Prerelease())
}

// comparePrerelease compares two prerelease strings following the SemVer
// precedence rules, except that each identifier is further split into digit and
// non-digit runs. That makes the counter in tags like "beta9" and "beta10"
// compare numerically, and treats "beta10" as equal to "beta.10".
// A release without a prerelease outranks any prerelease of the same version.
func comparePrerelease(a, b string) int {
	if a == b {
		return 0
	}

	if a == "" {
		return 1
	}

	if b == "" {
		return -1
	}

	tokensA := prereleaseTokens(a)
	tokensB := prereleaseTokens(b)

	for i := 0; i < len(tokensA) && i < len(tokensB); i++ {
		if result := comparePrereleaseToken(tokensA[i], tokensB[i]); result != 0 {
			return result
		}
	}

	// A larger set of prerelease tokens takes precedence when every shared token is equal.
	return compareInt(len(tokensA), len(tokensB))
}

// prereleaseTokens splits a prerelease string on dots and then into digit and
// non-digit runs, e.g. "beta10" and "beta.10" both become []string{"beta", "10"}.
func prereleaseTokens(s string) []string {
	var tokens []string

	for identifier := range strings.SplitSeq(s, ".") {
		tokens = append(tokens, splitDigitRuns(identifier)...)
	}

	return tokens
}

// comparePrereleaseToken compares a single flattened prerelease token.
func comparePrereleaseToken(a, b string) int {
	numericA, numericB := isDigitRun(a), isDigitRun(b)

	switch {
	case numericA && numericB:
		return compareNumericRuns(a, b)
	case numericA != numericB:
		// Numeric identifiers always have lower precedence than alphanumeric ones.
		if numericA {
			return -1
		}

		return 1
	default:
		return strings.Compare(a, b)
	}
}

// splitDigitRuns splits s into consecutive runs of digits and non-digits,
// e.g. "beta10" becomes []string{"beta", "10"}.
func splitDigitRuns(s string) []string {
	if s == "" {
		return nil
	}

	var runs []string

	start := 0
	digits := isASCIIDigit(s[0])

	for i := 1; i < len(s); i++ {
		if isASCIIDigit(s[i]) == digits {
			continue
		}

		runs = append(runs, s[start:i])
		start = i
		digits = isASCIIDigit(s[i])
	}

	return append(runs, s[start:])
}

// compareNumericRuns compares two digit runs by value without parsing them,
// so arbitrarily long counters cannot overflow.
func compareNumericRuns(a, b string) int {
	trimmedA := strings.TrimLeft(a, "0")
	trimmedB := strings.TrimLeft(b, "0")

	if result := compareInt(len(trimmedA), len(trimmedB)); result != 0 {
		return result
	}

	return strings.Compare(trimmedA, trimmedB)
}

func isDigitRun(s string) bool {
	return s != "" && isASCIIDigit(s[0])
}

func isASCIIDigit(c byte) bool {
	return c >= '0' && c <= '9'
}

func compareInt(a, b int) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	default:
		return 0
	}
}

func compareUint64(a, b uint64) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	default:
		return 0
	}
}
