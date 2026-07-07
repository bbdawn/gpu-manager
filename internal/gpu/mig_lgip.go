package gpu

import (
	"regexp"
	"strconv"
)

// MigProfile is one row from nvidia-smi mig -lgip (GPU instance profile).
type MigProfile struct {
	Name  string // e.g. "MIG 1g.5gb"
	ID    string // profile ID for -cgi
	Free  int
	Total int
}

var lgipProfileLine = regexp.MustCompile(`MIG\s+(\S+)\s+(\d+)\s+(\d+)/(\d+)`)

// ParseLgipProfiles extracts profiles from nvidia-smi mig -lgip stdout.
func ParseLgipProfiles(output string) []MigProfile {
	var out []MigProfile
	for _, m := range lgipProfileLine.FindAllStringSubmatch(output, -1) {
		if len(m) != 5 {
			continue
		}
		free, _ := strconv.Atoi(m[3])
		total, _ := strconv.Atoi(m[4])
		out = append(out, MigProfile{
			Name:  "MIG " + m[1],
			ID:    m[2],
			Free:  free,
			Total: total,
		})
	}
	return out
}

// CreatableProfiles returns profiles where Free > 0 (생성 가능한 수량이 있는 것만).
func CreatableProfiles(profiles []MigProfile) []MigProfile {
	var out []MigProfile
	for _, p := range profiles {
		if p.Free > 0 {
			out = append(out, p)
		}
	}
	return out
}
