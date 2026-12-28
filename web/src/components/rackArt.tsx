// Rack 그림에 쓰는 장비 앞면. 실제 장비의 앞면 구성을 본떠 SVG 로 그린다.
// 색은 장비 실물(금속, 플라스틱, 표시등)을 흉내 낸 것이라 디자인 토큰이 아니라 이 파일에서만 쓴다.
// Figma 로 옮길 때 그대로 벡터가 되도록 pattern, gradient, defs 는 쓰지 않는다.
import type { ReactNode } from "react";

export const ART_W = 104; // 랙 안쪽(19인치 구간)의 폭(px)
export const ART_U = 11; // 1U 의 높이(px)

const C = {
  chassis: "#2b3038",
  chassisEdge: "#5d6673",
  ear: "#3b424c",
  screw: "#9aa3af",
  hole: "#0d0f12",
  metal: "#aab2bd",
  metalDark: "#6b7380",
  nvidia: "#76b900",
  idle: "#4b525d",
  ok: "#4ad66a",
  warn: "#ffb347",
  bad: "#ff5a68",
  off: "#7a828e",
};

type Health = "ok" | "warn" | "bad";

const Svg = ({ h, children }: { h: number; children: ReactNode }) => (
  <svg width={ART_W} height={h} viewBox={`0 0 ${ART_W} ${h}`} aria-hidden="true" style={{ display: "block" }}>
    {children}
  </svg>
);

/** 장비 본체와 양쪽 고정 귀(rack ear). */
const Chassis = ({ h, fill = C.chassis }: { h: number; fill?: string }) => (
  <>
    <rect x={0.5} y={0.5} width={ART_W - 1} height={h - 1} rx={1} fill={fill} stroke={C.chassisEdge} />
    <rect x={1} y={1} width={4} height={h - 2} fill={C.ear} />
    <rect x={ART_W - 5} y={1} width={4} height={h - 2} fill={C.ear} />
    {[3, ART_W - 3].map((x) => (h > 14 ? [3.5, h - 3.5] : [h / 2]).map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r={0.9} fill={C.screw} />))}
  </>
);

/** 상태 표시등. 색만으로 구분하지 않도록 정상은 원, 주의는 사각형, 장애는 마름모다. */
const Led = ({ x, y, health }: { x: number; y: number; health: Health }) =>
  health === "ok" ? (
    <circle cx={x} cy={y} r={1.6} fill={C.ok} />
  ) : health === "warn" ? (
    <rect x={x - 1.6} y={y - 1.6} width={3.2} height={3.2} fill={C.warn} />
  ) : (
    <rect x={x - 1.6} y={y - 1.6} width={3.2} height={3.2} fill={C.bad} transform={`rotate(45 ${x} ${y})`} />
  );

/** 통풍 그릴이 있는 모듈 하나(팬 모듈 또는 GPU 케이지 덮개). 가로 홈과 손잡이로 그린다. */
function Grille({ x, y, w, h, handle = true }: { x: number; y: number; w: number; h: number; handle?: boolean }) {
  const slats = Math.max(2, Math.floor((h - 3) / 2.2));
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={0.6} fill="#1b1e23" stroke="#4d5560" strokeWidth={0.5} />
      {Array.from({ length: slats }, (_, i) => (
        <line key={i} x1={x + 1.6} y1={y + 2 + i * 2.2} x2={x + w - 1.6} y2={y + 2 + i * 2.2} stroke="#3c434d" strokeWidth={0.9} />
      ))}
      {handle && <rect x={x + w / 2 - 2} y={y + h - 2.4} width={4} height={1.4} rx={0.5} fill={C.metalDark} />}
    </g>
  );
}

/** 세로로 꽂힌 2.5인치 드라이브 캐리어. */
function Drive({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={0.4} fill="#454c57" stroke="#7b8490" strokeWidth={0.4} />
      <rect x={x + 0.8} y={y + 1} width={w - 1.6} height={h * 0.45} fill="#2a2f37" />
      <circle cx={x + w / 2} cy={y + h - 1.6} r={0.55} fill={C.ok} />
    </g>
  );
}

/**
 * GPU 서버 앞면. 실제 GPU 서버는 GPU 가 섀시 안에 있어 앞에서 보이지 않으므로 카드를 그리지 않는다.
 * - 4U 이상(8-GPU 서버): 위쪽은 핫스왑 팬 모듈의 통풍 그릴, 아래쪽은 NVMe 베이와 조작부.
 * - 2U(4-GPU 이하): 양옆에 GPU 케이지의 통풍 덮개, 가운데에 드라이브 베이.
 * GPU 는 앞면의 표시등 줄로 나타낸다. 한 칸이 GPU 한 장이고, 할당된 GPU 는 초록으로 켜진다.
 */
export function ServerArt({ units, gpus, busy, health }: { units: number; gpus: number; busy: number; health: Health }) {
  const h = units * ART_U;
  const tall = units >= 4;
  const x0 = 7.5;
  const w = ART_W - 15;
  const leds = { h: 3.2, y: tall ? h * 0.56 : h - 6.4 };
  const seg = Math.min(8, (w - 22) / gpus);
  return (
    <Svg h={h}>
      <Chassis h={h} />
      {tall ? (
        <>
          {Array.from({ length: 6 }, (_, i) => (
            <Grille key={i} x={x0 + i * (w / 6)} y={2.5} w={w / 6 - 1} h={leds.y - 4.5} />
          ))}
          {Array.from({ length: 8 }, (_, i) => (
            <Drive key={i} x={x0 + i * 6.6} y={leds.y + leds.h + 2.5} w={5.6} h={h - leds.y - leds.h - 5} />
          ))}
          {/* 조작부: 전원 버튼, USB, VGA */}
          <circle cx={ART_W - 13} cy={h - 6.5} r={2.3} fill="none" stroke={C.metal} strokeWidth={0.8} />
          <rect x={ART_W - 29} y={h - 8.6} width={5} height={2.2} fill={C.hole} stroke={C.metalDark} strokeWidth={0.4} />
          <rect x={ART_W - 29} y={h - 5.2} width={9} height={2.8} rx={0.6} fill="#27407a" />
          <rect
            x={x0 + 55}
            y={leds.y + leds.h + 2.5}
            width={ART_W - 29 - x0 - 58}
            height={h - leds.y - leds.h - 5}
            rx={0.5}
            fill="#1b1e23"
            stroke="#4d5560"
            strokeWidth={0.4}
          />
        </>
      ) : (
        <>
          <Grille x={x0} y={2.5} w={w * 0.27} h={leds.y - 4.5} handle={false} />
          <Grille x={x0 + w * 0.73} y={2.5} w={w * 0.27} h={leds.y - 4.5} handle={false} />
          {Array.from({ length: 8 }, (_, i) => (
            <Drive key={i} x={x0 + w * 0.29 + i * ((w * 0.42) / 8)} y={2.5} w={(w * 0.42) / 8 - 0.8} h={leds.y - 4.5} />
          ))}
          <circle cx={ART_W - 22} cy={leds.y + leds.h / 2} r={1.6} fill="none" stroke={C.metal} strokeWidth={0.7} />
        </>
      )}
      {/* GPU 표시등 줄 */}
      {Array.from({ length: gpus }, (_, i) => (
        <rect
          key={i}
          x={x0 + 0.5 + i * seg}
          y={leds.y}
          width={seg - 1.4}
          height={leds.h}
          rx={0.6}
          fill={i < busy ? C.nvidia : "#111418"}
          stroke={i < busy ? "#9be22d" : "#59606b"}
          strokeWidth={0.4}
        />
      ))}
      <Led x={ART_W - 11.5} y={leds.y + leds.h / 2} health={health} />
    </Svg>
  );
}

/** 1U 스위치 앞면: 관리 포트와 상태등, 두 줄로 놓인 포트, 오른쪽의 업링크 포트. */
export function SwitchArt({ units = 1 }: { units?: number }) {
  const h = units * ART_U;
  const mid = h / 2;
  const ports = 16;
  return (
    <Svg h={h}>
      <Chassis h={h} fill="#22262d" />
      <circle cx={8.5} cy={mid} r={1} fill={C.ok} />
      <rect x={11} y={mid - 2} width={4.4} height={4} rx={0.4} fill={C.hole} stroke={C.metalDark} strokeWidth={0.5} />
      {Array.from({ length: ports * 2 }, (_, i) => {
        const col = i % ports;
        const x = 18.5 + col * 3.9 + Math.floor(col / 4) * 0.8;
        const y = i < ports ? mid - 4 : mid + 0.6;
        return (
          <g key={i}>
            <rect x={x} y={y} width={3.3} height={3.3} rx={0.3} fill={C.hole} stroke="#7b8490" strokeWidth={0.4} />
            {/* 링크가 올라온 포트의 표시등 */}
            {(i * 7) % 5 !== 0 && <rect x={x + 0.6} y={i < ports ? y - 0.5 : y + 3.2} width={2} height={0.6} fill={C.ok} />}
          </g>
        );
      })}
      {[0, 1].map((i) => (
        <rect key={i} x={ART_W - 19 + i * 6.4} y={mid - 2.2} width={5.4} height={4.4} rx={0.4} fill={C.hole} stroke={C.metal} strokeWidth={0.5} />
      ))}
    </Svg>
  );
}

/** 스토리지 앞면. 2.5인치(SFF)는 세로로 꽂힌 캐리어 한 줄, 3.5인치(LFF)는 가로 캐리어를 격자로 놓는다. */
export function StorageArt({ units, lff }: { units: number; lff: boolean }) {
  const h = units * ART_U;
  const area = { x: 7.5, y: 2, w: ART_W - 15, h: h - 4 };
  const cols = lff ? 4 : 24;
  const rows = lff ? 3 : 1;
  const cw = area.w / cols;
  const ch = area.h / rows;
  return (
    <Svg h={h}>
      <Chassis h={h} fill="#262a31" />
      {Array.from({ length: cols * rows }, (_, i) => {
        const x = area.x + (i % cols) * cw;
        const y = area.y + Math.floor(i / cols) * ch;
        return (
          <g key={i}>
            <rect x={x + 0.3} y={y + 0.3} width={cw - 0.6} height={ch - 0.6} rx={0.4} fill="#454c57" stroke="#7b8490" strokeWidth={0.4} />
            {lff ? (
              <>
                {/* 캐리어 손잡이와 통풍 홈 */}
                <rect x={x + 1.4} y={y + 1.2} width={3} height={ch - 2.4} fill="#2a2f37" />
                {[0, 1, 2].map((k) => (
                  <line key={k} x1={x + 6} y1={y + 1.6 + k * 1.3} x2={x + cw - 3.4} y2={y + 1.6 + k * 1.3} stroke="#2a2f37" strokeWidth={0.5} />
                ))}
                <circle cx={x + cw - 1.8} cy={y + ch / 2} r={0.6} fill={C.ok} />
              </>
            ) : (
              <>
                <rect x={x + 0.9} y={y + 1.4} width={cw - 1.8} height={ch * 0.45} fill="#2a2f37" />
                <circle cx={x + cw / 2} cy={y + ch - 2.2} r={0.55} fill={C.ok} />
              </>
            )}
          </g>
        );
      })}
    </Svg>
  );
}

/** 1U PDU 앞면: 차단기, 부하 표시창, 콘센트(C13) 줄. */
export function PduArt({ units = 1 }: { units?: number }) {
  const h = units * ART_U;
  const mid = h / 2;
  return (
    <Svg h={h}>
      <Chassis h={h} fill="#1f2228" />
      <rect x={8} y={mid - 2.6} width={5} height={5.2} rx={0.5} fill="#e0852a" />
      <rect x={9.4} y={mid - 1.6} width={2.2} height={1.4} fill="#7a4310" />
      <rect x={15.5} y={mid - 2.4} width={11} height={4.8} rx={0.4} fill="#0b1a10" stroke={C.metalDark} strokeWidth={0.4} />
      <rect x={17} y={mid - 0.9} width={5.5} height={1.8} fill="#3fd67a" />
      {Array.from({ length: 8 }, (_, i) => (
        <g key={i}>
          <rect x={30 + i * 8.4} y={mid - 2.8} width={6.6} height={5.6} rx={1} fill={C.hole} stroke="#7b8490" strokeWidth={0.5} />
          <line x1={31.8 + i * 8.4} y1={mid} x2={34.8 + i * 8.4} y2={mid} stroke="#59606b" strokeWidth={0.7} />
        </g>
      ))}
    </Svg>
  );
}

/** 종류를 모르는 장비: 통풍 홈만 있는 앞판. */
export function PanelArt({ units }: { units: number }) {
  const h = units * ART_U;
  return (
    <Svg h={h}>
      <Chassis h={h} />
      {Array.from({ length: 18 }, (_, i) => (
        <line key={i} x1={10 + i * 4.8} y1={3} x2={10 + i * 4.8} y2={h - 3} stroke="#1a1d22" strokeWidth={1.4} />
      ))}
    </Svg>
  );
}
