package gpu

import (
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"

	"github.com/NVIDIA/go-nvml/pkg/nvml"
)

// MigProfileList is the result of a MIG GPU instance profile query.
type MigProfileList struct {
	Profiles []MigProfile
	Text     string // 화면 표시용
	Source   string // "nvml" 또는 "nvidia-smi" (NVML 실패 시 폴백)
}

// ListMigProfiles returns MIG GPU instance profiles.
// NVML로 조회하고, NVML을 쓸 수 없으면 기존 `nvidia-smi mig -lgip` 파싱으로 폴백한다.
func ListMigProfiles() MigProfileList {
	var profiles []MigProfile
	var notes []string
	err := withNVML(func(lib nvml.Interface) error {
		var e error
		profiles, notes, e = listMigProfilesNVML(lib)
		return e
	})
	if err != nil {
		raw := RunNvidiaSmiMigLgip()
		return MigProfileList{
			Profiles: ParseLgipProfiles(raw),
			Text:     "# " + err.Error() + "\n# → nvidia-smi mig -lgip 출력으로 대체합니다.\n\n" + raw,
			Source:   "nvidia-smi",
		}
	}
	return MigProfileList{
		Profiles: profiles,
		Text:     formatMigProfiles(profiles, notes),
		Source:   "nvml",
	}
}

// listMigProfilesNVML reads GPU instance profiles of every MIG-enabled GPU.
// notes 에는 프로파일을 조회하지 않은 GPU의 사유(MIG 꺼짐/미지원)가 담긴다.
func listMigProfilesNVML(lib nvml.Interface) (profiles []MigProfile, notes []string, err error) {
	count, ret := lib.DeviceGetCount()
	if ret != nvml.SUCCESS {
		return nil, nil, fmt.Errorf("GPU 개수 조회 실패: %s", lib.ErrorString(ret))
	}
	for i := 0; i < count; i++ {
		dev, ret := lib.DeviceGetHandleByIndex(i)
		if ret != nvml.SUCCESS {
			return nil, nil, fmt.Errorf("GPU %d 핸들 조회 실패: %s", i, lib.ErrorString(ret))
		}
		gpuName, _ := dev.GetName()

		cur, _, ret := dev.GetMigMode()
		if ret != nvml.SUCCESS {
			notes = append(notes, fmt.Sprintf("GPU %d (%s): MIG 미지원", i, gpuName))
			continue
		}
		if cur != nvml.DEVICE_MIG_ENABLE {
			notes = append(notes, fmt.Sprintf("GPU %d (%s): MIG 모드 꺼짐", i, gpuName))
			continue
		}

		var perGPU []MigProfile
		for idx := 0; idx < nvml.GPU_INSTANCE_PROFILE_COUNT; idx++ {
			info, ret := dev.GetGpuInstanceProfileInfo(idx)
			if ret != nvml.SUCCESS {
				// 이 GPU가 지원하지 않는 프로파일 (NOT_SUPPORTED / INVALID_ARGUMENT)
				continue
			}
			free, ret := dev.GetGpuInstanceRemainingCapacity(&info)
			if ret != nvml.SUCCESS {
				return nil, nil, fmt.Errorf("GPU %d 프로파일 %d 여유 수량 조회 실패: %s", i, info.Id, lib.ErrorString(ret))
			}
			name, ok := migProfileNameV2(dev, idx)
			if !ok {
				name = derivedMigProfileName(idx, info)
			}
			perGPU = append(perGPU, MigProfile{
				GPU:      i,
				GPUName:  gpuName,
				Name:     name,
				ID:       strconv.Itoa(int(info.Id)),
				Free:     free,
				Total:    int(info.InstanceCount),
				Slices:   int(info.SliceCount),
				MemoryMB: info.MemorySizeMB,
			})
		}
		sort.SliceStable(perGPU, func(a, b int) bool {
			if perGPU[a].Slices != perGPU[b].Slices {
				return perGPU[a].Slices < perGPU[b].Slices
			}
			if perGPU[a].MemoryMB != perGPU[b].MemoryMB {
				return perGPU[a].MemoryMB < perGPU[b].MemoryMB
			}
			return perGPU[a].Name < perGPU[b].Name
		})
		if len(perGPU) == 0 {
			notes = append(notes, fmt.Sprintf("GPU %d (%s): 조회된 프로파일 없음", i, gpuName))
		}
		profiles = append(profiles, perGPU...)
	}
	return profiles, notes, nil
}

// migProfileNameV2 returns the driver-provided profile name (예: "MIG 1g.5gb+me").
// 구형 드라이버는 v2 조회를 지원하지 않으므로 실패하면 ok=false.
// 변수로 둔 이유: mock 디바이스는 v2 핸들러를 지원하지 않아 테스트에서 교체한다.
var migProfileNameV2 = func(dev nvml.Device, profileIdx int) (name string, ok bool) {
	info, ret := dev.GetGpuInstanceProfileInfoV(profileIdx).V2()
	if ret != nvml.SUCCESS {
		return "", false
	}
	name = strings.TrimSpace(int8String(info.Name[:]))
	if name == "" {
		return "", false
	}
	if !strings.HasPrefix(name, "MIG ") {
		name = "MIG " + name
	}
	return name, true
}

// derivedMigProfileName builds an approximate name when the driver gives none.
// 근사값이다: 메모리 GB 반올림과 변형 접미사가 nvidia-smi 표기와 다를 수 있다. 생성에는 ID를 쓰므로 표시용으로만 사용.
func derivedMigProfileName(profileIdx int, info nvml.GpuInstanceProfileInfo) string {
	gb := int(math.Round(float64(info.MemorySizeMB) / 1000))
	name := fmt.Sprintf("MIG %dg.%dgb", info.SliceCount, gb)
	switch profileIdx {
	case nvml.GPU_INSTANCE_PROFILE_1_SLICE_REV1, nvml.GPU_INSTANCE_PROFILE_2_SLICE_REV1:
		name += "+me"
	case nvml.GPU_INSTANCE_PROFILE_1_SLICE_GFX, nvml.GPU_INSTANCE_PROFILE_2_SLICE_GFX,
		nvml.GPU_INSTANCE_PROFILE_3_SLICE_GFX, nvml.GPU_INSTANCE_PROFILE_4_SLICE_GFX:
		name += "+gfx"
	case nvml.GPU_INSTANCE_PROFILE_1_SLICE_NO_ME, nvml.GPU_INSTANCE_PROFILE_2_SLICE_NO_ME:
		name += "-me"
	case nvml.GPU_INSTANCE_PROFILE_1_SLICE_ALL_ME, nvml.GPU_INSTANCE_PROFILE_2_SLICE_ALL_ME:
		name += "+me.all"
	}
	return name
}

func formatMigProfiles(profiles []MigProfile, notes []string) string {
	var b strings.Builder
	b.WriteString("====================================================\n")
	b.WriteString("🔍 MIG GPU instance 프로파일 (NVML)\n")
	b.WriteString("====================================================\n")

	lastGPU := -1
	for _, p := range profiles {
		if p.GPU != lastGPU {
			lastGPU = p.GPU
			b.WriteString(fmt.Sprintf("\nGPU %d: %s\n", p.GPU, p.GPUName))
			b.WriteString(fmt.Sprintf("  %-20s %-5s %-10s %-12s %-8s\n", "NAME", "ID", "여유/전체", "메모리", "슬라이스"))
			b.WriteString("  ------------------------------------------------------------\n")
		}
		b.WriteString(fmt.Sprintf("  %-20s %-5s %-10s %-12s %-8d\n",
			p.Name, p.ID, fmt.Sprintf("%d/%d", p.Free, p.Total), fmt.Sprintf("%d MiB", p.MemoryMB), p.Slices))
	}
	if len(profiles) == 0 {
		b.WriteString("\n# MIG 모드가 켜진 GPU가 없습니다.\n")
	}
	if len(notes) > 0 {
		b.WriteString("\n")
		for _, n := range notes {
			b.WriteString("# " + n + "\n")
		}
	}
	return b.String()
}
