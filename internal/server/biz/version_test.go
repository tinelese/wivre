package biz

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCompareVersions(t *testing.T) {
	tests := []struct {
		name string
		a    string
		b    string
		want int
	}{
		{name: "equal", a: "v1.0.0", b: "v1.0.0", want: 0},
		{name: "major", a: "v2.0.0", b: "v1.0.0", want: 1},
		{name: "minor", a: "v1.1.0", b: "v1.2.0", want: -1},
		{name: "patch", a: "v1.0.2", b: "v1.0.1", want: 1},
		{name: "beta below ten", a: "v1.0.0-beta5", b: "v1.0.0-beta6", want: -1},
		{name: "beta across ten", a: "v1.0.0-beta10", b: "v1.0.0-beta9", want: 1},
		{name: "beta across hundred", a: "v1.0.0-beta100", b: "v1.0.0-beta99", want: 1},
		{name: "glued equals dotted", a: "v1.0.0-beta10", b: "v1.0.0-beta.10", want: 0},
		{name: "padded counter equals bare counter", a: "v1.0.0-beta010", b: "v1.0.0-beta10", want: 0},
		{name: "long counters do not overflow", a: "v1.0.0-beta99999999999999999999", b: "v1.0.0-beta99999999999999999998", want: 1},
		{name: "bare name precedes counter", a: "v1.0.0-beta", b: "v1.0.0-beta1", want: -1},
		{name: "alpha precedes beta", a: "v1.0.0-alpha10", b: "v1.0.0-beta1", want: -1},
		{name: "beta precedes rc", a: "v1.0.0-beta10", b: "v1.0.0-rc1", want: -1},
		{name: "stable outranks beta", a: "v1.0.0", b: "v1.0.0-beta10", want: 1},
		{name: "build metadata ignored", a: "v1.0.0+build.2", b: "v1.0.0+build.1", want: 0},
		{name: "missing v prefix", a: "1.0.0-beta10", b: "v1.0.0-beta9", want: 1},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := CompareVersions(tt.a, tt.b)
			require.NoError(t, err)
			require.Equal(t, tt.want, got, "CompareVersions(%q, %q)", tt.a, tt.b)

			// The comparison must be antisymmetric.
			reverse, err := CompareVersions(tt.b, tt.a)
			require.NoError(t, err)
			require.Equal(t, -tt.want, reverse, "CompareVersions(%q, %q)", tt.b, tt.a)
		})
	}

	t.Run("reports invalid versions", func(t *testing.T) {
		_, err := CompareVersions("invalid", "v1.0.0")
		require.Error(t, err)

		_, err = CompareVersions("v1.0.0", "")
		require.Error(t, err)
	})
}
