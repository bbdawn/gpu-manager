package gpu

import (
	"strings"
	"testing"

	"github.com/NVIDIA/go-nvml/pkg/nvml"
	"github.com/NVIDIA/go-nvml/pkg/nvml/mock/dgxa100"
)

// dgxa100 mock: A100-SXM4-40GB 8장. GPU 0만 MIG를 켜고 조회한다.
func TestListMigProfilesNVML(t *testing.T) {
	orig := migProfileNameV2
	defer func() { migProfileNameV2 = orig }()
	// mock 디바이스는 v2 조회를 지원하지 않으므로: 1g.5gb만 드라이버 이름, 나머지는 파생 이름.
	migProfileNameV2 = func(dev nvml.Device, idx int) (string, bool) {
		if idx == nvml.GPU_INSTANCE_PROFILE_1_SLICE {
			return "MIG 1g.5gb", true
		}
		return "", false
	}

	srv := dgxa100.New()
	for i, d := range srv.Devices {
		dev := d.(*dgxa100.Device)
		dev.GetGpuInstanceRemainingCapacityFunc = func(info *nvml.GpuInstanceProfileInfo) (int, nvml.Return) {
			if info.SliceCount == 1 {
				return 4, nvml.SUCCESS
			}
			return 0, nvml.SUCCESS
		}
		if i == 0 {
			if ret, _ := dev.SetMigMode(nvml.DEVICE_MIG_ENABLE); ret != nvml.SUCCESS {
				t.Fatalf("SetMigMode: %v", ret)
			}
		}
	}

	profiles, notes, err := listMigProfilesNVML(srv)
	if err != nil {
		t.Fatal(err)
	}
	if len(profiles) == 0 {
		t.Fatal("no profiles")
	}
	if len(notes) != 7 {
		t.Errorf("want 7 notes for MIG-disabled GPUs, got %d: %v", len(notes), notes)
	}
	for i, p := range profiles {
		if p.GPU != 0 {
			t.Errorf("profile from MIG-disabled GPU: %+v", p)
		}
		if i > 0 && profiles[i-1].Slices > p.Slices {
			t.Errorf("not sorted by slices: %+v before %+v", profiles[i-1], p)
		}
	}
	first := profiles[0]
	if first.Name != "MIG 1g.5gb" || first.Slices != 1 || first.Total != 7 || first.Free != 4 || first.MemoryMB != 4864 {
		t.Errorf("first profile: %+v", first)
	}
	last := profiles[len(profiles)-1]
	if last.Name != "MIG 7g.40gb" || last.Total != 1 || last.Free != 0 {
		t.Errorf("last profile (derived name): %+v", last)
	}
	for _, p := range CreatableProfiles(profiles) {
		if p.Slices != 1 {
			t.Errorf("creatable should only be 1-slice profiles: %+v", p)
		}
	}

	text := formatMigProfiles(profiles, notes)
	for _, want := range []string{"GPU 0:", "MIG 1g.5gb", "4/7", "4864 MiB", "GPU 7", "MIG 모드 꺼짐"} {
		if !strings.Contains(text, want) {
			t.Errorf("formatted text missing %q:\n%s", want, text)
		}
	}
	t.Log("\n" + text)
}
