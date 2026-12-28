package gpu

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"gpu-manager/internal/inventory"
)

// sysfs 를 흉내 낸 디렉터리에서 NVIDIA GPU 만, 바인딩된 드라이버와 함께 골라내는지 확인한다.
func TestScanNvidiaPCI(t *testing.T) {
	root := t.TempDir()
	orig := sysfsPCIDevices
	sysfsPCIDevices = root
	defer func() { sysfsPCIDevices = orig }()

	add := func(addr, vendor, device, class, driver, group, numa string) {
		dir := filepath.Join(root, addr)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		for name, v := range map[string]string{"vendor": vendor, "device": device, "class": class, "numa_node": numa} {
			os.WriteFile(filepath.Join(dir, name), []byte(v+"\n"), 0o644)
		}
		if driver != "" {
			os.Symlink("../../../bus/pci/drivers/"+driver, filepath.Join(dir, "driver"))
		}
		if group != "" {
			os.Symlink("../../../kernel/iommu_groups/"+group, filepath.Join(dir, "iommu_group"))
		}
	}
	add("0000:86:00.0", "0x10de", "0x20b0", "0x030200", "vfio-pci", "42", "1")
	add("0000:3b:00.0", "0x10de", "0x20b0", "0x030200", "nvidia", "17", "0")
	add("0000:af:00.0", "0x10de", "0x2321", "0x030000", "", "", "-1")               // 미바인딩, IOMMU 꺼짐, NUMA 없음
	add("0000:3b:00.1", "0x10de", "0x1aef", "0x040300", "snd_hda_intel", "17", "0") // GPU 의 오디오 기능
	add("0000:00:02.0", "0x8086", "0x3e92", "0x030000", "i915", "1", "0")           // 다른 제조사

	got := ScanNvidiaPCI()
	if len(got) != 3 {
		t.Fatalf("NVIDIA GPU 3개를 기대했지만 %d개: %+v", len(got), got)
	}
	if got[0].Address != "0000:3b:00.0" || got[0].Driver != "nvidia" || got[0].IOMMUGroup != "17" || got[0].ProductID != "20b0" || got[0].Class != "0302" {
		t.Errorf("첫 장치: %+v", got[0])
	}
	if got[0].NUMANode == nil || *got[0].NUMANode != 0 {
		t.Errorf("NUMA 노드 0 을 기대: %+v", got[0].NUMANode)
	}
	if got[1].Address != "0000:86:00.0" || got[1].Driver != "vfio-pci" {
		t.Errorf("둘째 장치: %+v", got[1])
	}
	if got[2].Driver != "" || got[2].IOMMUGroup != "" || got[2].NUMANode != nil {
		t.Errorf("미바인딩 장치는 빈 값이어야 한다: %+v", got[2])
	}
}

func TestScanNvidiaPCINoSysfs(t *testing.T) {
	orig := sysfsPCIDevices
	sysfsPCIDevices = filepath.Join(t.TempDir(), "missing")
	defer func() { sysfsPCIDevices = orig }()
	if got := ScanNvidiaPCI(); got != nil {
		t.Errorf("sysfs 가 없으면 nil: %+v", got)
	}
}

func TestOSReleasePrettyName(t *testing.T) {
	content := "NAME=\"Ubuntu\"\nPRETTY_NAME=\"Ubuntu 22.04.4 LTS\"\nID=ubuntu\n"
	if got := osReleasePrettyName(content); got != "Ubuntu 22.04.4 LTS" {
		t.Errorf("got %q", got)
	}
	if got := osReleasePrettyName("ID=x\n"); got != "" {
		t.Errorf("없으면 빈 문자열: %q", got)
	}
}

// 가짜 GPU 모드로 전체 수집을 돌려, JSON 으로 왕복해도 값이 유지되는지 확인한다.
func TestCollectInventoryMock(t *testing.T) {
	t.Setenv(mockEnv, "dgxa100")
	orig := migProfileNameV2
	defer func() { migProfileNameV2 = orig }()

	raw, err := json.Marshal(CollectInventory())
	if err != nil {
		t.Fatal(err)
	}
	var r inventory.Report
	if err := json.Unmarshal(raw, &r); err != nil {
		t.Fatal(err)
	}
	if r.Schema != inventory.SchemaVersion || r.Source != "mock" {
		t.Fatalf("schema=%d source=%q", r.Schema, r.Source)
	}
	if len(r.Warnings) != 0 {
		t.Errorf("경고가 없어야 한다: %v", r.Warnings)
	}
	if len(r.GPUs) != 8 {
		t.Fatalf("GPU 8장을 기대: %d", len(r.GPUs))
	}
	g0, g2 := r.GPUs[0], r.GPUs[2]
	if !g0.MigEnabled || g0.MigDevices != 2 || g0.UtilizationPct != nil {
		t.Errorf("GPU 0 은 MIG 켜짐·인스턴스 2개·사용률 없음: %+v", g0)
	}
	if g2.MigEnabled || g2.UtilizationPct == nil || g2.TemperatureC == nil || g2.PowerWatts == nil {
		t.Errorf("GPU 2 는 MIG 꺼짐·측정값 있음: %+v", g2)
	}
	if len(r.MigInstances) != 2 || r.MigInstances[0].GPU != 0 || r.MigInstances[0].Profile != "MIG 3g.20gb" {
		t.Errorf("MIG 인스턴스: %+v", r.MigInstances)
	}
	if g0.PCIBusID != "00000000:07:00.0" || len(r.PCIDevices) != 11 || len(r.Mdevs) != 3 || r.Mdevs[2].InUse {
		t.Errorf("가짜 PCI·mdev: bus=%q pci=%d mdev=%+v", g0.PCIBusID, len(r.PCIDevices), r.Mdevs)
	}
	if len(r.MigInstances) != 2 || r.MigInstances[0].Placement != "0:3" || r.MigInstances[1].Placement != "3:1" {
		t.Errorf("가짜 MIG 위치: %+v", r.MigInstances)
	}
	// GPU 0 은 7 슬라이스 중 4개를 썼다. 1g 는 3개, 3g 는 1개, 7g 는 0개가 남아야 한다.
	free := map[string]int{}
	for _, p := range r.MigProfiles {
		if p.GPU == 0 {
			free[p.Name] = p.Free
		}
	}
	if free["MIG 1g.5gb"] != 3 || free["MIG 3g.20gb"] != 1 || free["MIG 7g.40gb"] != 0 {
		t.Errorf("GPU 0 잔여: %v", free)
	}
}
