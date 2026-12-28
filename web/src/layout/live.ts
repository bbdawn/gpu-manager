// 실제 서버에 연결된 빌드에서 gpu-server 의 데이터를 쓰는 화면. 여기에 없는 화면은 예시 데이터다.
// routes.tsx 에서 화면을 실제 데이터로 바꿀 때 함께 고친다.
const exact = ["/gpus", "/mig", "/passthrough", "/reconcile"];

export const isLivePath = (pathname: string) => pathname === "/nodes" || pathname.startsWith("/nodes/") || exact.includes(pathname);
