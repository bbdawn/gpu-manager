package gpu

import (
	"regexp"
	"strings"
)

// MigGI is a GPU instance from nvidia-smi / nvidia-smi -L (Device N).
type MigGI struct {
	ID   string // GI ID for -gi / -lci
	Name string // e.g. "MIG 3g.20gb"
}

// MigCI is a compute instance row from nvidia-smi mig -lci -gi <GI>.
type MigCI struct {
	ID   string // CI ID for -dci -ci
	Name string // e.g. "MIG 1g.5gb"
}

// MigSliceRow is one MIG slice (GPU / GI / CI / 프로파일). NVML 또는 nvidia-smi 테이블에서 만든다.
type MigSliceRow struct {
	GPUID     string
	GPUName   string // NVML 조회 시에만 채워짐
	GIID      string
	CIID      string // NVML 조회에서 CI가 없는 GI는 빈 문자열
	MigDev    string // MIG 열 (슬라이스 인덱스). nvidia-smi 폴백에서만 채워짐
	Profile   string // 예: MIG 2g.10gb
	Placement string // 슬라이스 위치 "시작:크기". NVML 조회 시에만 채워짐
}

// migProfileTokenRE matches "MIG 2g.10gb, Device 0:" / "MIG 2g.10gb Device 0:" (-L 한 줄 안).
var migProfileTokenRE = regexp.MustCompile(`MIG\s+(\S+)\s*,?\s*Device\s+(\d+):`)

// ParseMigProfileByGI maps Device 번호(문자열) → 프로파일. 테이블 GI ID와 숫자가 같을 때만 맞아떨어짐(환경 따라 드묾).
func ParseMigProfileByGI(smiL string) map[string]string {
	out := make(map[string]string)
	for _, m := range migProfileTokenRE.FindAllStringSubmatch(smiL, -1) {
		if len(m) != 3 {
			continue
		}
		prof := strings.TrimRight(strings.TrimSpace(m[1]), ",)")
		out[m[2]] = "MIG " + prof
	}
	return out
}

// parseMigProfilesOrderedByGPU collects, per GPU index, each MIG profile in **-L 출력 순서**.
// 테이블의 GI 열(6,7,9,11)과 -L의 "Device N"은 서로 다른 의미라서, 프로파일은 이 순서로 테이블 행과 짝을 맞춤.
//
// nvidia-smi -L은 MIG를 GPU 헤더 다음 **들여쓴 연속 줄**로만 쓰는 경우가 많음:
//
//	GPU 0: NVIDIA A100 ... (UUID: ...)
//	  MIG 2g.10gb     Device  0: (UUID: ...)
//	  MIG 1g.5gb      Device  1: (UUID: ...)
//
// 이런 줄에는 "GPU N:"이 없으므로, 마지막으로 본 GPU 인덱스를 유지한다.
func parseMigProfilesOrderedByGPU(smiL string) map[string][]string {
	gpuLineRE := regexp.MustCompile(`GPU\s+(\d+):`)
	out := make(map[string][]string)
	lastGPU := ""
	for _, line := range strings.Split(smiL, "\n") {
		if gm := gpuLineRE.FindStringSubmatch(line); gm != nil {
			lastGPU = gm[1]
		}
		if lastGPU == "" {
			continue
		}
		for _, m := range migProfileTokenRE.FindAllStringSubmatch(line, -1) {
			if len(m) != 3 {
				continue
			}
			prof := strings.TrimRight(strings.TrimSpace(m[1]), ",)")
			out[lastGPU] = append(out[lastGPU], "MIG "+prof)
		}
	}
	return out
}

// ParseMigDeviceSliceRows returns every data row in the MIG devices table (GI·CI·MIG dev 한 줄씩).
func ParseMigDeviceSliceRows(smiFull string) []MigSliceRow {
	block := migDevicesTableBlock(smiFull)
	if block == "" {
		return nil
	}
	var out []MigSliceRow
	for _, m := range reMigDevicesTableRow.FindAllStringSubmatch(block, -1) {
		if len(m) != 5 {
			continue
		}
		out = append(out, MigSliceRow{
			GPUID: m[1],
			GIID:  m[2],
			CIID:  m[3],
			MigDev: m[4],
		})
	}
	return out
}

// BuildMigDelRows combines MIG devices 테이블 행과 nvidia-smi -L 프로파일명. 테이블이 없으면 GI 목록만 fallback.
func BuildMigDelRows(smiFull, smiL string) []MigSliceRow {
	byOrder := parseMigProfilesOrderedByGPU(smiL)
	byDeviceNum := ParseMigProfileByGI(smiL)
	rows := ParseMigDeviceSliceRows(smiFull)
	perGPUIdx := make(map[string]int)
	for i := range rows {
		gpu := rows[i].GPUID
		order := byOrder[gpu]
		idx := perGPUIdx[gpu]
		if idx < len(order) {
			rows[i].Profile = order[idx]
		}
		if rows[i].Profile == "" {
			if p, ok := byDeviceNum[rows[i].GIID]; ok {
				rows[i].Profile = p
			}
		}
		perGPUIdx[gpu] = idx + 1
	}
	if len(rows) > 0 {
		return rows
	}
	for _, g := range ParseMigGIsFromSmi(smiFull) {
		r := MigSliceRow{
			GIID:    g.ID,
			CIID:    "0",
			Profile: g.Name,
		}
		if p, ok := byDeviceNum[g.ID]; ok {
			r.Profile = p
		}
		rows = append(rows, r)
	}
	return rows
}

// MIG devices 테이블 행: |  GPU  GI  CI  MIG  |  (일반 nvidia-smi 출력)
var reMigDevicesTableRow = regexp.MustCompile(`\|\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+\|`)

// migDevicesTableBlock returns the slice of output between "MIG devices:" and "Processes:".
func migDevicesTableBlock(output string) string {
	const start = "MIG devices:"
	a := strings.Index(output, start)
	if a < 0 {
		return ""
	}
	rest := output[a:]
	b := strings.Index(rest, "Processes:")
	if b > 0 {
		return rest[:b]
	}
	return rest
}

func parseMigGIsFromMigDevicesTable(output string) []MigGI {
	block := migDevicesTableBlock(output)
	if block == "" {
		return nil
	}
	seen := make(map[string]struct{})
	var out []MigGI
	for _, m := range reMigDevicesTableRow.FindAllStringSubmatch(block, -1) {
		if len(m) != 5 {
			continue
		}
		gpuID, giID := m[1], m[2]
		if _, ok := seen[giID]; ok {
			continue
		}
		seen[giID] = struct{}{}
		out = append(out, MigGI{
			ID:   giID,
			Name: "GPU " + gpuID + ", GI " + giID,
		})
	}
	return out
}

// ParseMigGIsFromSmi extracts MIG GPU instances from:
//   - nvidia-smi -L 스타일: "MIG … Device N:"
//   - 일반 nvidia-smi: "MIG devices:" 아래 | GPU GI CI MIG | 테이블
func ParseMigGIsFromSmi(output string) []MigGI {
	var out []MigGI
	for _, m := range migProfileTokenRE.FindAllStringSubmatch(output, -1) {
		if len(m) != 3 {
			continue
		}
		prof := strings.TrimRight(strings.TrimSpace(m[1]), ",)")
		out = append(out, MigGI{
			Name: "MIG " + prof,
			ID:   m[2],
		})
	}
	if len(out) > 0 {
		return out
	}
	return parseMigGIsFromMigDevicesTable(output)
}

// 구형: | GPU  GI  CI  Name  Profile  Instance | (한 줄에 GI·CI·이름)
var reLciRowLegacy = regexp.MustCompile(`\|\s*\d+\s+(\d+)\s+(\d+)\s+(MIG\s+[^\|]+?)\s+(\d+)\s+(\d+)\s*\|`)

// 신형 (driver 570+ 등): "Compute instances:" 아래
// | GPU  GPU Instance  Name  Profile  Instance  Placement |
// |   0      9       MIG 1g.5gb           0         0          0:1     |
// CI는 Instance ID 열(-dci -ci 인자).
var reLciRowComputeInstances = regexp.MustCompile(`\|\s*\d+\s+\d+\s+(MIG\s+\S+)\s+(\d+)\s+(\d+)\s+(\d+:\d+)\s*\|`)

func parseMigCIsFromLciComputeInstancesTable(output string) []MigCI {
	block := output
	if i := strings.Index(output, "Compute instances:"); i >= 0 {
		block = output[i:]
	}
	var out []MigCI
	for _, m := range reLciRowComputeInstances.FindAllStringSubmatch(block, -1) {
		if len(m) != 5 {
			continue
		}
		name := strings.TrimSpace(m[1])
		ciID := m[3]
		out = append(out, MigCI{
			ID:   ciID,
			Name: name,
		})
	}
	return out
}

// ParseMigCIsFromLci extracts compute instances from nvidia-smi mig -lci -gi output.
func ParseMigCIsFromLci(output string) []MigCI {
	var out []MigCI
	for _, m := range reLciRowLegacy.FindAllStringSubmatch(output, -1) {
		if len(m) != 6 {
			continue
		}
		ciID := m[2]
		name := strings.TrimSpace(m[3])
		out = append(out, MigCI{
			ID:   ciID,
			Name: name,
		})
	}
	if len(out) > 0 {
		return out
	}
	return parseMigCIsFromLciComputeInstancesTable(output)
}
