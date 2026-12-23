package gpu

import (
	"regexp"
	"strconv"
)

// MigProfile is one MIG GPU instance profile on one GPU (NVML 또는 nvidia-smi mig -lgip).
type MigProfile struct {
	GPU      int    // GPU 인덱스. nvidia-smi 폴백 파싱에서는 -1 (알 수 없음)
	GPUName  string // NVML 조회 시에만 채워짐
	Name     string // e.g. "MIG 1g.5gb"
	ID       string // profile ID for -cgi
	Free     int
	Total    int
	Slices   int    // NVML 조회 시에만 채워짐
	MemoryMB uint64 // NVML 조회 시에만 채워짐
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
			GPU:   -1,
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
