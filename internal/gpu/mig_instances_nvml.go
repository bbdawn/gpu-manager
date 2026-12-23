package gpu

import (
	"fmt"
	"sort"
	"strconv"
	"strings"

	"github.com/NVIDIA/go-nvml/pkg/nvml"
)

// MigInstanceList is the current MIG GI/CI list (삭제 화면용).
type MigInstanceList struct {
	Rows   []MigSliceRow
	Text   string // 화면 표시용 (NVML 표, 폴백 시 nvidia-smi 출력)
	TextL  string // 폴백 시에만: nvidia-smi -L 출력
	Source string // "nvml" 또는 "nvidia-smi"
}

// migGI is one GPU instance with its compute instances, as enumerated via NVML.
type migGI struct {
	gi         nvml.GpuInstance
	info       nvml.GpuInstanceInfo
	profileIdx int
	profile    nvml.GpuInstanceProfileInfo
	cis        []migCI
}

type migCI struct {
	ci   nvml.ComputeInstance
	info nvml.ComputeInstanceInfo
}

// nvmlErr turns an NVML return code into an operator-friendly message.
func nvmlErr(lib nvml.Interface, ret nvml.Return) string {
	switch ret {
	case nvml.ERROR_IN_USE:
		return "사용 중입니다 (VM 또는 프로세스가 점유)"
	case nvml.ERROR_NO_PERMISSION:
		return "권한이 없습니다 (root로 실행 필요)"
	case nvml.ERROR_INSUFFICIENT_RESOURCES:
		return "여유 슬라이스가 없습니다"
	}
	return lib.ErrorString(ret)
}

// unsupported reports return codes that mean "this GPU/GI has no such profile".
func unsupported(ret nvml.Return) bool {
	return ret == nvml.ERROR_NOT_SUPPORTED || ret == nvml.ERROR_INVALID_ARGUMENT
}

// enumComputeInstances lists all compute instances of a GPU instance.
func enumComputeInstances(lib nvml.Interface, gi nvml.GpuInstance) ([]migCI, error) {
	var out []migCI
	for p := 0; p < nvml.COMPUTE_INSTANCE_PROFILE_COUNT; p++ {
		for e := 0; e < nvml.COMPUTE_INSTANCE_ENGINE_PROFILE_COUNT; e++ {
			ciProfile, ret := gi.GetComputeInstanceProfileInfo(p, e)
			if ret != nvml.SUCCESS {
				continue
			}
			cis, ret := gi.GetComputeInstances(&ciProfile)
			if unsupported(ret) {
				continue
			}
			if ret != nvml.SUCCESS {
				return nil, fmt.Errorf("compute instance 조회 실패: %s", nvmlErr(lib, ret))
			}
			for _, ci := range cis {
				info, ret := ci.GetInfo()
				if ret != nvml.SUCCESS {
					return nil, fmt.Errorf("compute instance 정보 조회 실패: %s", nvmlErr(lib, ret))
				}
				out = append(out, migCI{ci: ci, info: info})
			}
		}
	}
	sort.Slice(out, func(a, b int) bool { return out[a].info.Id < out[b].info.Id })
	return out, nil
}

// enumMigInstances lists all GPU instances (with compute instances) on one MIG-enabled GPU.
func enumMigInstances(lib nvml.Interface, dev nvml.Device) ([]migGI, error) {
	var out []migGI
	for idx := 0; idx < nvml.GPU_INSTANCE_PROFILE_COUNT; idx++ {
		profile, ret := dev.GetGpuInstanceProfileInfo(idx)
		if ret != nvml.SUCCESS {
			continue
		}
		gis, ret := dev.GetGpuInstances(&profile)
		if unsupported(ret) {
			continue
		}
		if ret != nvml.SUCCESS {
			return nil, fmt.Errorf("GPU instance 조회 실패: %s", nvmlErr(lib, ret))
		}
		for _, gi := range gis {
			info, ret := gi.GetInfo()
			if ret != nvml.SUCCESS {
				return nil, fmt.Errorf("GPU instance 정보 조회 실패: %s", nvmlErr(lib, ret))
			}
			cis, err := enumComputeInstances(lib, gi)
			if err != nil {
				return nil, fmt.Errorf("GI %d: %w", info.Id, err)
			}
			out = append(out, migGI{gi: gi, info: info, profileIdx: idx, profile: profile, cis: cis})
		}
	}
	sort.Slice(out, func(a, b int) bool { return out[a].info.Id < out[b].info.Id })
	return out, nil
}

// migEnabledDevice returns the device handle if MIG mode is on; otherwise a reason.
func migEnabledDevice(lib nvml.Interface, gpuIdx int) (nvml.Device, error) {
	dev, ret := lib.DeviceGetHandleByIndex(gpuIdx)
	if ret != nvml.SUCCESS {
		return nil, fmt.Errorf("GPU %d 핸들 조회 실패: %s", gpuIdx, nvmlErr(lib, ret))
	}
	cur, _, ret := dev.GetMigMode()
	if ret != nvml.SUCCESS {
		return nil, fmt.Errorf("GPU %d: MIG 미지원", gpuIdx)
	}
	if cur != nvml.DEVICE_MIG_ENABLE {
		return nil, fmt.Errorf("GPU %d: MIG 모드가 꺼져 있습니다", gpuIdx)
	}
	return dev, nil
}

func migProfileName(dev nvml.Device, idx int, profile nvml.GpuInstanceProfileInfo) string {
	if name, ok := migProfileNameV2(dev, idx); ok {
		return name
	}
	return derivedMigProfileName(idx, profile)
}

// listMigInstancesNVML returns one row per compute instance (CI 없는 GI는 CIID가 빈 행 하나).
func listMigInstancesNVML(lib nvml.Interface) (rows []MigSliceRow, notes []string, err error) {
	count, ret := lib.DeviceGetCount()
	if ret != nvml.SUCCESS {
		return nil, nil, fmt.Errorf("GPU 개수 조회 실패: %s", nvmlErr(lib, ret))
	}
	for i := 0; i < count; i++ {
		dev, derr := migEnabledDevice(lib, i)
		if derr != nil {
			notes = append(notes, derr.Error())
			continue
		}
		gpuName, _ := dev.GetName()
		gis, err := enumMigInstances(lib, dev)
		if err != nil {
			return nil, nil, fmt.Errorf("GPU %d: %w", i, err)
		}
		for _, g := range gis {
			row := MigSliceRow{
				GPUID:     strconv.Itoa(i),
				GPUName:   gpuName,
				GIID:      strconv.Itoa(int(g.info.Id)),
				Profile:   migProfileName(dev, g.profileIdx, g.profile),
				Placement: fmt.Sprintf("%d:%d", g.info.Placement.Start, g.info.Placement.Size),
			}
			if len(g.cis) == 0 {
				rows = append(rows, row)
				continue
			}
			for _, c := range g.cis {
				r := row
				r.CIID = strconv.Itoa(int(c.info.Id))
				rows = append(rows, r)
			}
		}
	}
	return rows, notes, nil
}

func formatMigInstances(rows []MigSliceRow, notes []string) string {
	var b strings.Builder
	b.WriteString("====================================================\n")
	b.WriteString("🔍 MIG GPU/Compute instance 현황 (NVML)\n")
	b.WriteString("====================================================\n")
	lastGPU := ""
	for _, r := range rows {
		if r.GPUID != lastGPU {
			lastGPU = r.GPUID
			b.WriteString(fmt.Sprintf("\nGPU %s: %s\n", r.GPUID, r.GPUName))
			b.WriteString(fmt.Sprintf("  %-5s %-5s %-20s %-12s\n", "GI", "CI", "PROFILE", "위치(시작:크기)"))
			b.WriteString("  ------------------------------------------------\n")
		}
		ci := r.CIID
		if ci == "" {
			ci = "-"
		}
		b.WriteString(fmt.Sprintf("  %-5s %-5s %-20s %-12s\n", r.GIID, ci, r.Profile, r.Placement))
	}
	if len(rows) == 0 {
		b.WriteString("\n# 생성된 MIG 인스턴스가 없습니다.\n")
	}
	if len(notes) > 0 {
		b.WriteString("\n")
		for _, n := range notes {
			b.WriteString("# " + n + "\n")
		}
	}
	return b.String()
}

// ListMigInstances returns the current GI/CI list.
// NVML로 조회하고, NVML을 쓸 수 없으면 기존 nvidia-smi 출력 파싱으로 폴백한다.
func ListMigInstances() MigInstanceList {
	var rows []MigSliceRow
	var notes []string
	err := withNVML(func(lib nvml.Interface) error {
		var e error
		rows, notes, e = listMigInstancesNVML(lib)
		return e
	})
	if err != nil {
		smi, smiL := RunNvidiaSmi(), RunNvidiaSmiL()
		return MigInstanceList{
			Rows:   BuildMigDelRows(smi, smiL),
			Text:   "# " + err.Error() + "\n# → nvidia-smi 출력으로 대체합니다.\n\n" + smi,
			TextL:  smiL,
			Source: "nvidia-smi",
		}
	}
	return MigInstanceList{Rows: rows, Text: formatMigInstances(rows, notes), Source: "nvml"}
}

// createMigInstanceNVML creates a GPU instance and one default compute instance (GI 전체 사용)
// on the given GPU. `nvidia-smi mig -i <gpu> -cgi <id> -C` 와 같은 결과.
// CI 생성에 실패하면 방금 만든 GI를 되돌린다.
func createMigInstanceNVML(lib nvml.Interface, gpuIdx int, profileID uint32) (row MigSliceRow, err error) {
	dev, err := migEnabledDevice(lib, gpuIdx)
	if err != nil {
		return row, err
	}

	var profile nvml.GpuInstanceProfileInfo
	profileIdx := -1
	for idx := 0; idx < nvml.GPU_INSTANCE_PROFILE_COUNT; idx++ {
		info, ret := dev.GetGpuInstanceProfileInfo(idx)
		if ret == nvml.SUCCESS && info.Id == profileID {
			profile, profileIdx = info, idx
			break
		}
	}
	if profileIdx < 0 {
		return row, fmt.Errorf("GPU %d에 프로파일 ID %d가 없습니다", gpuIdx, profileID)
	}

	gi, ret := dev.CreateGpuInstance(&profile)
	if ret != nvml.SUCCESS {
		return row, fmt.Errorf("GPU instance 생성 실패: %s", nvmlErr(lib, ret))
	}
	// 이후 단계가 실패하면 GI를 되돌린다.
	rollback := func(cause error) error {
		if dret := gi.Destroy(); dret != nvml.SUCCESS {
			return fmt.Errorf("%w (생성한 GI 되돌리기도 실패: %s — CI 없는 GI가 남아 있습니다)", cause, nvmlErr(lib, dret))
		}
		return fmt.Errorf("%w (생성한 GI는 되돌렸습니다)", cause)
	}

	giInfo, ret := gi.GetInfo()
	if ret != nvml.SUCCESS {
		return row, rollback(fmt.Errorf("GPU instance 정보 조회 실패: %s", nvmlErr(lib, ret)))
	}

	// 기본 CI: 이 GI가 지원하는 CI 프로파일 중 슬라이스가 가장 큰 것 (= GI 전체 사용).
	var ciProfile nvml.ComputeInstanceProfileInfo
	found := false
	for p := 0; p < nvml.COMPUTE_INSTANCE_PROFILE_COUNT; p++ {
		info, ret := gi.GetComputeInstanceProfileInfo(p, nvml.COMPUTE_INSTANCE_ENGINE_PROFILE_SHARED)
		if ret != nvml.SUCCESS {
			continue
		}
		if !found || info.SliceCount > ciProfile.SliceCount {
			ciProfile, found = info, true
		}
	}
	if !found {
		return row, rollback(fmt.Errorf("compute instance 프로파일을 찾을 수 없습니다"))
	}

	ci, ret := gi.CreateComputeInstance(&ciProfile)
	if ret != nvml.SUCCESS {
		return row, rollback(fmt.Errorf("compute instance 생성 실패: %s", nvmlErr(lib, ret)))
	}

	gpuName, _ := dev.GetName()
	row = MigSliceRow{
		GPUID:     strconv.Itoa(gpuIdx),
		GPUName:   gpuName,
		GIID:      strconv.Itoa(int(giInfo.Id)),
		Profile:   migProfileName(dev, profileIdx, profile),
		Placement: fmt.Sprintf("%d:%d", giInfo.Placement.Start, giInfo.Placement.Size),
	}
	if ciInfo, ret := ci.GetInfo(); ret == nvml.SUCCESS {
		row.CIID = strconv.Itoa(int(ciInfo.Id))
	}
	return row, nil
}

// migDeleteResult describes what deleteMigInstanceNVML actually removed.
type migDeleteResult struct {
	CIDeleted    bool
	GIDeleted    bool
	RemainingCIs int // GI를 남긴 경우, 남아 있는 CI 수
}

// deleteMigInstanceNVML destroys one compute instance and then its GPU instance.
// 같은 GI에 다른 CI가 남아 있으면 GI는 지우지 않는다. ciID가 nil이면 (CI 없는 GI) GI만 지운다.
func deleteMigInstanceNVML(lib nvml.Interface, gpuIdx int, giID uint32, ciID *uint32) (res migDeleteResult, err error) {
	dev, err := migEnabledDevice(lib, gpuIdx)
	if err != nil {
		return res, err
	}
	gis, err := enumMigInstances(lib, dev)
	if err != nil {
		return res, err
	}
	var target *migGI
	for i := range gis {
		if gis[i].info.Id == giID {
			target = &gis[i]
			break
		}
	}
	if target == nil {
		return res, fmt.Errorf("GPU %d에 GI %d가 없습니다 (이미 삭제되었을 수 있습니다)", gpuIdx, giID)
	}

	remaining := len(target.cis)
	if ciID != nil {
		var ci nvml.ComputeInstance
		for _, c := range target.cis {
			if c.info.Id == *ciID {
				ci = c.ci
				break
			}
		}
		if ci == nil {
			return res, fmt.Errorf("GPU %d GI %d에 CI %d가 없습니다 (이미 삭제되었을 수 있습니다)", gpuIdx, giID, *ciID)
		}
		if ret := ci.Destroy(); ret != nvml.SUCCESS {
			return res, fmt.Errorf("CI %d 삭제 실패: %s", *ciID, nvmlErr(lib, ret))
		}
		res.CIDeleted = true
		remaining--
	}

	if remaining > 0 {
		res.RemainingCIs = remaining
		return res, nil
	}
	if ret := target.gi.Destroy(); ret != nvml.SUCCESS {
		return res, fmt.Errorf("GI %d 삭제 실패: %s", giID, nvmlErr(lib, ret))
	}
	res.GIDeleted = true
	return res, nil
}

// currentMigInstancesText returns the instance table for appending to a result screen.
func currentMigInstancesText(lib nvml.Interface) string {
	rows, notes, err := listMigInstancesNVML(lib)
	if err != nil {
		return "# 현황 조회 실패: " + err.Error() + "\n"
	}
	return formatMigInstances(rows, notes)
}

// CreateMigInstanceNVML creates GI + 기본 CI for the selected profile on its GPU and returns result text.
func CreateMigInstanceNVML(p MigProfile) string {
	var b strings.Builder
	b.WriteString(fmt.Sprintf("=== MIG 생성 (NVML): GPU %d, %s (ID %s) ===\n\n", p.GPU, p.Name, p.ID))
	id, perr := strconv.ParseUint(p.ID, 10, 32)
	if perr != nil || p.GPU < 0 {
		b.WriteString("✘ 잘못된 선택입니다: GPU " + strconv.Itoa(p.GPU) + ", ID " + p.ID + "\n")
		return b.String()
	}
	err := withNVML(func(lib nvml.Interface) error {
		row, err := createMigInstanceNVML(lib, p.GPU, uint32(id))
		if err != nil {
			b.WriteString("✘ " + err.Error() + "\n\n")
		} else {
			b.WriteString(fmt.Sprintf("✔ 생성 완료: GI %s, CI %s, 위치(시작:크기) %s\n\n", row.GIID, row.CIID, row.Placement))
		}
		b.WriteString(currentMigInstancesText(lib))
		return nil
	})
	if err != nil {
		b.WriteString("✘ " + err.Error() + "\n")
	}
	return b.String()
}

// DeleteMigInstanceNVML deletes the selected CI (and its GI when no CI remains) and returns result text.
func DeleteMigInstanceNVML(row MigSliceRow) string {
	var b strings.Builder
	ciLabel := row.CIID
	if ciLabel == "" {
		ciLabel = "-"
	}
	b.WriteString(fmt.Sprintf("=== MIG 삭제 (NVML): GPU %s, GI %s, CI %s, %s ===\n\n", row.GPUID, row.GIID, ciLabel, row.Profile))

	gpuIdx, e1 := strconv.Atoi(row.GPUID)
	gi, e2 := strconv.ParseUint(row.GIID, 10, 32)
	var ciID *uint32
	var e3 error
	if row.CIID != "" {
		var v uint64
		v, e3 = strconv.ParseUint(row.CIID, 10, 32)
		c := uint32(v)
		ciID = &c
	}
	if e1 != nil || e2 != nil || e3 != nil {
		b.WriteString("✘ 잘못된 선택입니다.\n")
		return b.String()
	}

	err := withNVML(func(lib nvml.Interface) error {
		res, err := deleteMigInstanceNVML(lib, gpuIdx, uint32(gi), ciID)
		if res.CIDeleted {
			b.WriteString("✔ CI " + row.CIID + " 삭제 완료\n")
		}
		if res.GIDeleted {
			b.WriteString("✔ GI " + row.GIID + " 삭제 완료\n")
		}
		if res.RemainingCIs > 0 {
			b.WriteString(fmt.Sprintf("• GI %s에 다른 CI %d개가 남아 있어 GI는 유지했습니다.\n", row.GIID, res.RemainingCIs))
		}
		if err != nil {
			b.WriteString("✘ " + err.Error() + "\n")
			if res.CIDeleted && !res.GIDeleted {
				b.WriteString("  (CI는 삭제되었고 GI만 남아 있습니다.)\n")
			}
		}
		b.WriteString("\n" + currentMigInstancesText(lib))
		return nil
	})
	if err != nil {
		b.WriteString("✘ " + err.Error() + "\n")
	}
	return b.String()
}
