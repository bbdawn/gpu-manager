package gpu

import (
	"bytes"
	"fmt"
	"os/exec"
	"strings"
)

// RunNvidiaSmi runs `nvidia-smi` and returns stdout+stderr (whitelist/일반 조회용).
func RunNvidiaSmi() string {
	return runCmd("nvidia-smi")
}

// RunNvidiaSmiQuery runs `nvidia-smi -q` (device spec 상세 조회).
func RunNvidiaSmiQuery() string {
	return runCmd("nvidia-smi", "-q")
}

// RunNvidiaSmiMigLgip runs `nvidia-smi mig -lgip`.
func RunNvidiaSmiMigLgip() string {
	return runCmd("nvidia-smi", "mig", "-lgip")
}

// RunNvidiaSmiL runs `nvidia-smi -L` (GPU 목록).
func RunNvidiaSmiL() string {
	return runCmd("nvidia-smi", "-L")
}

// RunNvidiaSmiMigCgi creates MIG CI/GI with the given profile ID (e.g. "19").
// Runs: nvidia-smi mig -cgi <id> -C
func RunNvidiaSmiMigCgi(id string) string {
	return runCmd("nvidia-smi", "mig", "-cgi", id, "-C")
}

// RunNvidiaSmiMigDgi destroys a MIG GI. Runs: nvidia-smi mig -dgi -gi <giID>
func RunNvidiaSmiMigDgi(giID string) string {
	return runCmd("nvidia-smi", "mig", "-dgi", "-gi", giID)
}

// RunNvidiaSmiMigDci destroys a MIG CI. Runs: nvidia-smi mig -dci -gi <giID> -ci <ciID>
func RunNvidiaSmiMigDci(giID, ciID string) string {
	return runCmd("nvidia-smi", "mig", "-dci", "-gi", giID, "-ci", ciID)
}

// RunNvidiaSmiMigLci lists compute instances for a GPU instance. Runs: nvidia-smi mig -lci -gi <giID>
func RunNvidiaSmiMigLci(giID string) string {
	return runCmd("nvidia-smi", "mig", "-lci", "-gi", giID)
}

func runCmd(name string, args ...string) string {
	cmd := exec.Command(name, args...)
	var out, errOut bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &errOut
	if runErr := cmd.Run(); runErr != nil {
		return fmt.Sprintf("# %s %s\nError: %v\n%s", name, strings.Join(args, " "), runErr, errOut.String())
	}
	return out.String() + errOut.String()
}
