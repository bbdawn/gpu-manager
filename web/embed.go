//go:build embedweb

// Package web carries the built UI (web/dist) inside the gpu-server binary.
//
// `npm run build` 로 web/dist 를 만든 뒤 `go build -tags embedweb ./cmd/gpu-server` 로 빌드한다.
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var dist embed.FS

// Dist returns the built UI, or nil when the binary was built without it.
func Dist() fs.FS {
	sub, err := fs.Sub(dist, "dist")
	if err != nil {
		return nil
	}
	return sub
}
