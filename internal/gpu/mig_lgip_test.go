package gpu

import "testing"

func TestParseLgipProfiles(t *testing.T) {
	sample := `
+-------------------------------------------------------------------------------+
| GPU instance profiles:                                                        |
|   0  MIG 1g.5gb          19     4/7        4.75       No     14     0     0   |
|   0  MIG 1g.5gb+me       20     0/1        4.75       No     14     1     0   |
|   0  MIG 3g.20gb          9     0/2        19.62      No     42     2     0   |
+-------------------------------------------------------------------------------+
`
	got := ParseLgipProfiles(sample)
	if len(got) != 3 {
		t.Fatalf("want 3 profiles, got %d: %+v", len(got), got)
	}
	if got[0].Name != "MIG 1g.5gb" || got[0].ID != "19" || got[0].Free != 4 || got[0].Total != 7 {
		t.Errorf("first profile: %+v", got[0])
	}
	c := CreatableProfiles(got)
	if len(c) != 1 || c[0].ID != "19" {
		t.Fatalf("creatable want [19], got %+v", c)
	}
}
