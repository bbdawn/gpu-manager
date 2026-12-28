import { describe, expect, it } from "vitest";
import { createInstance, deleteInstance, freeStarts, migHosts, profiles, remaining, sliceCells, toggleMode, type MigGpu } from "./mig";

const p = (name: string) => profiles.find((x) => x.name === `MIG ${name}`)!;
const gpu = (...at: [string, number][]): MigGpu => ({
  mode: "on",
  instances: at.map(([name, start], gi) => ({ gi, ci: 0, profile: `MIG ${name}`, start, size: p(name).size })),
});

describe("슬라이스 배치", () => {
  it("빈 GPU 는 빈 7칸 하나다", () => {
    expect(sliceCells(gpu())).toEqual([[7, "free"]]);
  });
  it("Instance 사이와 뒤의 빈 칸을 따로 센다", () => {
    expect(sliceCells(gpu(["2g.20gb", 0], ["1g.10gb", 4]))).toEqual([
      [2, "used"],
      [2, "free"],
      [1, "used"],
      [2, "free"],
    ]);
  });
});

describe("생성 가능한 위치", () => {
  it("Profile 마다 정해진 시작 위치에만 놓는다", () => {
    expect(freeStarts(gpu(), p("3g.40gb"))).toEqual([0, 4]);
    expect(freeStarts(gpu(["1g.10gb", 1]), p("3g.40gb"))).toEqual([4]);
  });
  it("MIG 가 꺼진 GPU 에는 놓을 수 없다", () => {
    expect(freeStarts({ mode: "off", instances: [] }, p("1g.10gb"))).toEqual([]);
  });
  it("겹치지 않게 만들 수 있는 수를 센다", () => {
    expect(remaining(gpu(), p("2g.20gb"))).toBe(3);
    expect(remaining(gpu(["3g.40gb", 0]), p("1g.10gb"))).toBe(4);
    expect(remaining(gpu(["7g.80gb", 0]), p("1g.10gb"))).toBe(0);
  });
});

describe("생성과 삭제", () => {
  const host = "gpu-node-21";
  it("누른 GPU 에만 만들고 다른 GPU 는 그대로 둔다", () => {
    const before = migHosts[host].map((g) => g.instances.length);
    const made = createInstance(host, 1, "MIG 2g.20gb");
    expect(typeof made).toBe("object");
    expect(migHosts[host].map((g) => g.instances.length)).toEqual(before.map((n, i) => (i === 1 ? n + 1 : n)));
  });
  it("자리가 없으면 사유를 돌려주고 만들지 않는다", () => {
    expect(createInstance(host, 1, "MIG 7g.80gb")).toMatch(/빈 슬라이스가 없습니다/);
    expect(createInstance(host, 5, "MIG 1g.10gb")).toMatch(/MIG 모드/);
  });
  it("VM 이 쓰는 Instance 는 삭제를 거부한다", () => {
    const used = migHosts[host][2].instances[0];
    expect(deleteInstance(host, 2, used.gi)).toMatch(/사용 중/);
    expect(migHosts[host][2].instances).toHaveLength(1);
  });
  it("쓰지 않는 Instance 는 삭제하고, 없는 것은 알려준다", () => {
    const gi = migHosts[host][0].instances[0].gi;
    expect(deleteInstance(host, 0, gi)).toBeNull();
    expect(deleteInstance(host, 0, gi)).toMatch(/이미 삭제/);
  });
  it("Instance 가 남은 GPU 는 MIG 를 끌 수 없다", () => {
    expect(toggleMode(host, 4)).toMatch(/남아 있어/);
    expect(toggleMode(host, 3)).toBeNull();
    expect(migHosts[host][3].mode).toBe("off");
  });
});
