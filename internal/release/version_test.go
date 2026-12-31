package release

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestIsNewerVersion(t *testing.T) {
	tests := []struct {
		name    string
		current string
		latest  string
		want    bool
	}{
		{
			name:    "latest version is newer - major version",
			current: "v1.0.0",
			latest:  "v2.0.0",
			want:    true,
		},
		{
			name:    "latest version is newer - minor version",
			current: "v1.0.0",
			latest:  "v1.1.0",
			want:    true,
		},
		{
			name:    "latest version is newer - patch version",
			current: "v1.0.0",
			latest:  "v1.0.1",
			want:    true,
		},
		{
			name:    "latest version is same",
			current: "v1.0.0",
			latest:  "v1.0.0",
			want:    false,
		},
		{
			name:    "latest version is older",
			current: "v2.0.0",
			latest:  "v1.0.0",
			want:    false,
		},
		{
			name:    "versions without v prefix - latest newer",
			current: "1.0.0",
			latest:  "1.1.0",
			want:    true,
		},
		{
			name:    "mixed v prefix - current has v, latest doesn't",
			current: "v1.0.0",
			latest:  "1.1.0",
			want:    true,
		},
		{
			name:    "mixed v prefix - latest has v, current doesn't",
			current: "1.0.0",
			latest:  "v1.1.0",
			want:    true,
		},
		{
			name:    "complex version comparison",
			current: "v1.2.3",
			latest:  "v2.0.0",
			want:    true,
		},
		{
			name:    "same major, higher minor",
			current: "v1.5.0",
			latest:  "v1.6.0",
			want:    true,
		},
		{
			name:    "same major and minor, higher patch",
			current: "v1.5.2",
			latest:  "v1.5.3",
			want:    true,
		},
		{
			name:    "invalid current version",
			current: "invalid",
			latest:  "v1.0.0",
			want:    false,
		},
		{
			name:    "invalid latest version",
			current: "v1.0.0",
			latest:  "invalid",
			want:    false,
		},
		{
			name:    "both invalid versions",
			current: "invalid",
			latest:  "invalid",
			want:    false,
		},
		{
			name:    "empty current version",
			current: "",
			latest:  "v1.0.0",
			want:    false,
		},
		{
			name:    "empty latest version",
			current: "v1.0.0",
			latest:  "",
			want:    false,
		},
		{
			name:    "both empty versions",
			current: "",
			latest:  "",
			want:    false,
		},
		{
			name:    "prerelease versions - current is prerelease",
			current: "v1.0.0-beta",
			latest:  "v1.0.0",
			want:    true,
		},
		{
			name:    "prerelease versions - latest is prerelease",
			current: "v1.0.0",
			latest:  "v1.0.1-beta",
			want:    true,
		},
		{
			name:    "beta sequence is newer",
			current: "v1.0.0-beta5",
			latest:  "v1.0.0-beta6",
			want:    true,
		},
		{
			name:    "beta counter crosses ten boundary",
			current: "v1.0.0-beta9",
			latest:  "v1.0.0-beta10",
			want:    true,
		},
		{
			name:    "beta counter crosses ten boundary in reverse",
			current: "v1.0.0-beta10",
			latest:  "v1.0.0-beta9",
			want:    false,
		},
		{
			name:    "beta counter crosses hundred boundary",
			current: "v1.0.0-beta99",
			latest:  "v1.0.0-beta100",
			want:    true,
		},
		{
			name:    "dotted beta counter crosses ten boundary",
			current: "v1.0.0-beta.9",
			latest:  "v1.0.0-beta.10",
			want:    true,
		},
		{
			name:    "glued and dotted beta counters are equivalent",
			current: "v1.0.0-beta10",
			latest:  "v1.0.0-beta.10",
			want:    false,
		},
		{
			name:    "rc counter crosses ten boundary",
			current: "v1.0.0-rc9",
			latest:  "v1.0.0-rc10",
			want:    true,
		},
		{
			name:    "unstable build of the same beta outranks the beta",
			current: "v1.0.0-beta10",
			latest:  "v1.0.0-beta10-unstable.20260907",
			want:    true,
		},
		{
			name:    "unstable build precedes the next beta",
			current: "v1.0.0-beta9-unstable.20260907",
			latest:  "v1.0.0-beta10",
			want:    true,
		},
		{
			name:    "stable release outranks its beta",
			current: "v1.0.0-beta10",
			latest:  "v1.0.0",
			want:    true,
		},
		{
			name:    "build metadata",
			current: "v1.0.0+build.1",
			latest:  "v1.0.0+build.2",
			want:    false, // build metadata doesn't affect version comparison
		},
		{
			name:    "version with many digits",
			current: "v1.2.3",
			latest:  "v1.2.3.4",
			want:    false, // semver only supports 3-part versions
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := IsNewerVersion(tt.current, tt.latest)
			require.Equal(t, tt.want, got, "IsNewerVersion(%q, %q) = %v, want %v", tt.current, tt.latest, got, tt.want)
		})
	}
}
