package gpu

import (
	"strings"
	"testing"

	"github.com/NVIDIA/go-nvml/pkg/nvml"
	"github.com/NVIDIA/go-nvml/pkg/nvml/mock/dgxa100"
)

// newMigMock returns a mock A100 server with MIG enabled on GPU 0 and 1 only.
func newMigMock(t *testing.T) *dgxa100.Server {
	t.Helper()
	orig := migProfileNameV2
	t.Cleanup(func() { migProfileNameV2 = orig })
	// mock 디바이스는 v2 이름 조회를 지원하지 않는다 → 파생 이름 사용.
	migProfileNameV2 = func(nvml.Device, int) (string, bool) { return "", false }

	srv := dgxa100.New()
	for i := 0; i < 2; i++ {
		if ret, _ := srv.Devices[i].SetMigMode(nvml.DEVICE_MIG_ENABLE); ret != nvml.SUCCESS {
			t.Fatalf("SetMigMode: %v", ret)
		}
	}
	return srv
}

func profileID(t *testing.T, srv *dgxa100.Server, gpu, idx int) uint32 {
	t.Helper()
	info, ret := srv.Devices[gpu].GetGpuInstanceProfileInfo(idx)
	if ret != nvml.SUCCESS {
		t.Fatalf("profile %d: %v", idx, ret)
	}
	return info.Id
}

func u32(v uint32) *uint32 { return &v }

func TestMigCreateListDeleteNVML(t *testing.T) {
	srv := newMigMock(t)
	id1g := profileID(t, srv, 0, nvml.GPU_INSTANCE_PROFILE_1_SLICE)
	id3g := profileID(t, srv, 0, nvml.GPU_INSTANCE_PROFILE_3_SLICE)

	a, err := createMigInstanceNVML(srv, 0, id1g)
	if err != nil {
		t.Fatal(err)
	}
	if a.GPUID != "0" || a.CIID == "" || a.Profile != "MIG 1g.5gb" {
		t.Errorf("created row: %+v", a)
	}
	b, err := createMigInstanceNVML(srv, 0, id3g)
	if err != nil {
		t.Fatal(err)
	}
	if b.Profile != "MIG 3g.20gb" || b.GIID == a.GIID {
		t.Errorf("second row: %+v (first %+v)", b, a)
	}
	// GPU 1에 만든 것은 GPU 0 목록/삭제와 섞이면 안 된다.
	c, err := createMigInstanceNVML(srv, 1, id1g)
	if err != nil {
		t.Fatal(err)
	}

	rows, notes, err := listMigInstancesNVML(srv)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 3 {
		t.Fatalf("want 3 rows, got %+v", rows)
	}
	if rows[0].GPUID != "0" || rows[1].GPUID != "0" || rows[2].GPUID != "1" {
		t.Errorf("rows not grouped by GPU: %+v", rows)
	}
	if len(notes) != 6 {
		t.Errorf("want 6 notes (MIG 꺼진 GPU), got %v", notes)
	}
	text := formatMigInstances(rows, notes)
	for _, want := range []string{"GPU 0:", "GPU 1:", "MIG 1g.5gb", "MIG 3g.20gb", "MIG 모드가 꺼져"} {
		if !strings.Contains(text, want) {
			t.Errorf("text missing %q:\n%s", want, text)
		}
	}

	// GPU 0의 1g 삭제 → CI, GI 모두 삭제. GPU 1의 같은 프로파일은 그대로.
	gi, ci := mustU32(t, a.GIID), mustU32(t, a.CIID)
	res, err := deleteMigInstanceNVML(srv, 0, gi, u32(ci))
	if err != nil || !res.CIDeleted || !res.GIDeleted {
		t.Fatalf("delete: %+v, %v", res, err)
	}
	rows, _, _ = listMigInstancesNVML(srv)
	if len(rows) != 2 || rows[0].GIID != b.GIID || rows[1].GPUID != "1" || rows[1].GIID != c.GIID {
		t.Errorf("after delete: %+v", rows)
	}

	// 이미 지운 것을 다시 지우면 에러.
	if _, err := deleteMigInstanceNVML(srv, 0, gi, u32(ci)); err == nil {
		t.Error("deleting a missing GI should fail")
	}
}

func TestMigDeleteKeepsGIWithOtherCIs(t *testing.T) {
	srv := newMigMock(t)
	row, err := createMigInstanceNVML(srv, 0, profileID(t, srv, 0, nvml.GPU_INSTANCE_PROFILE_3_SLICE))
	if err != nil {
		t.Fatal(err)
	}
	// 같은 GI에 CI를 하나 더 만든다.
	dev := srv.Devices[0]
	gis, err := enumMigInstances(srv, dev)
	if err != nil || len(gis) != 1 {
		t.Fatalf("enum: %v %+v", err, gis)
	}
	ciProfile, ret := gis[0].gi.GetComputeInstanceProfileInfo(nvml.COMPUTE_INSTANCE_PROFILE_1_SLICE, nvml.COMPUTE_INSTANCE_ENGINE_PROFILE_SHARED)
	if ret != nvml.SUCCESS {
		t.Fatalf("ci profile: %v", ret)
	}
	if _, ret := gis[0].gi.CreateComputeInstance(&ciProfile); ret != nvml.SUCCESS {
		t.Fatalf("create ci: %v", ret)
	}

	gi, ci := mustU32(t, row.GIID), mustU32(t, row.CIID)
	res, err := deleteMigInstanceNVML(srv, 0, gi, u32(ci))
	if err != nil {
		t.Fatal(err)
	}
	if !res.CIDeleted || res.GIDeleted || res.RemainingCIs != 1 {
		t.Errorf("GI with another CI must be kept: %+v", res)
	}
	rows, _, _ := listMigInstancesNVML(srv)
	if len(rows) != 1 || rows[0].GIID != row.GIID || rows[0].CIID == row.CIID {
		t.Errorf("rows after partial delete: %+v", rows)
	}
}

func TestMigCreateRollsBackGIWhenCIFails(t *testing.T) {
	srv := newMigMock(t)
	dev := srv.Devices[0].(*dgxa100.Device)
	origCreate := dev.CreateGpuInstanceFunc
	dev.CreateGpuInstanceFunc = func(info *nvml.GpuInstanceProfileInfo) (nvml.GpuInstance, nvml.Return) {
		gi, ret := origCreate(info)
		gi.(*dgxa100.GpuInstance).CreateComputeInstanceFunc = func(*nvml.ComputeInstanceProfileInfo) (nvml.ComputeInstance, nvml.Return) {
			return nil, nvml.ERROR_INSUFFICIENT_RESOURCES
		}
		return gi, ret
	}

	_, err := createMigInstanceNVML(srv, 0, profileID(t, srv, 0, nvml.GPU_INSTANCE_PROFILE_1_SLICE))
	if err == nil || !strings.Contains(err.Error(), "되돌렸습니다") {
		t.Fatalf("want rollback error, got %v", err)
	}
	rows, _, _ := listMigInstancesNVML(srv)
	if len(rows) != 0 {
		t.Errorf("GI should be rolled back, got %+v", rows)
	}
}

func TestMigCreateErrors(t *testing.T) {
	srv := newMigMock(t)
	if _, err := createMigInstanceNVML(srv, 0, 9999); err == nil {
		t.Error("unknown profile ID should fail")
	}
	// GPU 5는 MIG 꺼짐
	if _, err := createMigInstanceNVML(srv, 5, profileID(t, srv, 0, nvml.GPU_INSTANCE_PROFILE_1_SLICE)); err == nil {
		t.Error("MIG-disabled GPU should fail")
	}
}

func TestMigDeleteInUse(t *testing.T) {
	srv := newMigMock(t)
	row, err := createMigInstanceNVML(srv, 0, profileID(t, srv, 0, nvml.GPU_INSTANCE_PROFILE_1_SLICE))
	if err != nil {
		t.Fatal(err)
	}
	gis, _ := enumMigInstances(srv, srv.Devices[0])
	gis[0].cis[0].ci.(*dgxa100.ComputeInstance).DestroyFunc = func() nvml.Return { return nvml.ERROR_IN_USE }

	res, err := deleteMigInstanceNVML(srv, 0, mustU32(t, row.GIID), u32(mustU32(t, row.CIID)))
	if err == nil || !strings.Contains(err.Error(), "사용 중") || res.CIDeleted || res.GIDeleted {
		t.Fatalf("want in-use error with nothing deleted, got %+v, %v", res, err)
	}
	if rows, _, _ := listMigInstancesNVML(srv); len(rows) != 1 {
		t.Errorf("instance must remain: %+v", rows)
	}
}

func mustU32(t *testing.T, s string) uint32 {
	t.Helper()
	var v uint32
	for _, c := range s {
		if c < '0' || c > '9' {
			t.Fatalf("not a number: %q", s)
		}
		v = v*10 + uint32(c-'0')
	}
	if s == "" {
		t.Fatal("empty id")
	}
	return v
}
