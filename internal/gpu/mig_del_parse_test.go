package gpu

import (
	"strings"
	"testing"
)

func TestParseMigGIsFromSmi_MigDevicesTable(t *testing.T) {
	sample := `
  | MIG devices:                                                                            |
  +------------------+----------------------------------+-----------+-----------------------+
  | GPU  GI  CI  MIG |                     Memory-Usage |        Vol|        Shared         |
  |      ID  ID  Dev |                       BAR1-Usage | SM     Unc| CE ENC  DEC  OFA  JPG |
  |==================+==================================+===========+=======================|
  |  0    6   0   0  |              57MiB /  9984MiB    | 28      0 |  2   0    1    0    0 |
  |  0    7   0   1  |            4765MiB /  4864MiB    | 14      0 |  1   0    0    0    0 |
  |  0    9   0   2  |              29MiB /  4864MiB    | 14      0 |  1   0    1    1    1 |
  |  0   11   0   3  |              29MiB /  4864MiB    | 14      0 |  1   0    0    0    0 |
  +------------------+----------------------------------+-----------+-----------------------+
  | Processes:                                                                              |
`
	gis := ParseMigGIsFromSmi(sample)
	if len(gis) != 4 {
		t.Fatalf("want 4 GIs, got %d: %#v", len(gis), gis)
	}
	want := []string{"6", "7", "9", "11"}
	for i, id := range want {
		if gis[i].ID != id {
			t.Errorf("gis[%d].ID = %q, want %q", i, gis[i].ID, id)
		}
	}
}

func TestParseMigGIsFromSmi_MigDeviceLineStyle(t *testing.T) {
	sample := `GPU 0: ... (MIG 3g.20gb, Device 0: ...)`
	gis := ParseMigGIsFromSmi(sample)
	if len(gis) != 1 || gis[0].ID != "0" || !strings.Contains(gis[0].Name, "3g.20gb") {
		t.Fatalf("unexpected: %#v", gis)
	}
}

func TestBuildMigDelRows_TableAndProfile(t *testing.T) {
	smi := `
  | MIG devices:                                                                            |
  |  0    6   0   0  |              57MiB /  9984MiB    | 28      0 |
  |  0    7   0   1  |            4765MiB /  4864MiB    | 14      0 |
  | Processes:                                                                              |
`
	// -L의 Device 0,1은 테이블 GI 6,7과 숫자가 달라도, GPU 0에서의 **순서**로 프로파일을 맞춤.
	smiL := `GPU 0: NVIDIA A100 (MIG 2g.10gb, Device 0: UUID: ...)
GPU 0: NVIDIA A100 (MIG 3g.20gb, Device 1: UUID: ...)`
	rows := BuildMigDelRows(smi, smiL)
	if len(rows) != 2 {
		t.Fatalf("want 2 rows, got %d %#v", len(rows), rows)
	}
	if rows[0].GIID != "6" || rows[0].CIID != "0" {
		t.Errorf("row0: %#v", rows[0])
	}
	if rows[0].Profile != "MIG 2g.10gb" {
		t.Errorf("row0 Profile = %q", rows[0].Profile)
	}
	if rows[1].GIID != "7" || rows[1].Profile != "MIG 3g.20gb" {
		t.Errorf("row1: %#v", rows[1])
	}
}

func TestParseMigProfilesOrderedByGPU(t *testing.T) {
	smiL := `GPU 0: x (MIG 1g.5gb, Device 0:)
GPU 0: y (MIG 2g.10gb, Device 1:)
GPU 1: z (MIG 3g.20gb, Device 0:)`
	m := parseMigProfilesOrderedByGPU(smiL)
	if len(m["0"]) != 2 || m["0"][0] != "MIG 1g.5gb" || m["0"][1] != "MIG 2g.10gb" {
		t.Errorf("GPU0: %#v", m["0"])
	}
	if len(m["1"]) != 1 || m["1"][0] != "MIG 3g.20gb" {
		t.Errorf("GPU1: %#v", m["1"])
	}
}

func TestParseMigProfilesOrderedByGPU_IndentedContinuation(t *testing.T) {
	smiL := `GPU 0: NVIDIA A100-PCIE-40GB (UUID: GPU-7da1d101-a4bf-12ae-ba9f-4ad45765de73)
    MIG 2g.10gb     Device  0: (UUID: MIG-10c1f9ff-88f9-595f-ad17-47a1baa1cbfb)
    MIG 1g.5gb      Device  1: (UUID: MIG-4f806150-1362-5b11-9241-78d85aad97a0)
    MIG 1g.5gb      Device  2: (UUID: MIG-ead5f43f-ff55-52a4-be71-01e1648feebc)`
	m := parseMigProfilesOrderedByGPU(smiL)
	if len(m["0"]) != 3 {
		t.Fatalf("want 3 profiles on GPU 0, got %#v", m["0"])
	}
	if m["0"][0] != "MIG 2g.10gb" || m["0"][1] != "MIG 1g.5gb" || m["0"][2] != "MIG 1g.5gb" {
		t.Errorf("GPU0 order: %#v", m["0"])
	}
}

func TestParseMigCIsFromLci_ComputeInstancesTable(t *testing.T) {
	sample := `
+--------------------------------------------------------------------+
| Compute instances:                                                 |
| GPU     GPU       Name             Profile   Instance   Placement  |
|       Instance                       ID        ID       Start:Size |
|         ID                                                         |
|====================================================================|
|   0      9       MIG 1g.5gb           0         0          0:1     |
+--------------------------------------------------------------------+
`
	cis := ParseMigCIsFromLci(sample)
	if len(cis) != 1 {
		t.Fatalf("want 1 CI, got %d: %#v", len(cis), cis)
	}
	if cis[0].ID != "0" {
		t.Errorf("CI ID = %q, want 0", cis[0].ID)
	}
	if !strings.Contains(cis[0].Name, "1g.5gb") {
		t.Errorf("Name = %q", cis[0].Name)
	}
}
