//go:build !embedweb

// Package web carries the built UI inside the gpu-server binary when built with -tags embedweb.
// 이 파일은 태그 없이 빌드할 때 쓰인다. Node 없이도 `go build ./...` 와 `go test ./...` 가 되게 한다.
package web

import "io/fs"

// Dist returns nil: this binary has no UI inside. gpu-server 의 -web-dir 로 디렉터리를 지정할 수 있다.
func Dist() fs.FS { return nil }
