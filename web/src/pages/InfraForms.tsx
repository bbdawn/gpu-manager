// 직접 등록하는 값(데이터센터, Rack, Host 위치, Rack 장비)의 등록·수정 폼.
import { useState } from "react";
import { Dialog, FormCols, FormList, FormListItem, FormRow } from "@/components";
import { addDevice, datacenterOf, datacenters, hostOf, placeHost, rackOf, racks, saveDatacenter, saveRack, unitsOf, type RackDevice } from "@/mocks/infra";

type Common = { open: boolean; onClose: () => void };
const text = (data: FormData, key: string) => String(data.get(key) ?? "").trim();

type ZoneRow = { key: number; original?: string; name: string };

/** id 를 주면 수정, 없으면 등록. 구역은 한 줄에 하나씩 추가한다. */
export function DatacenterForm({ open, onClose, id }: Common & { id?: string }) {
  const [error, setError] = useState<string | null>(null);
  const dc = id ? datacenterOf(id) : undefined;
  const [rows, setRows] = useState<ZoneRow[]>(() => (dc ? dc.zones.map((z, i) => ({ key: i, original: z, name: z })) : [{ key: 0, name: "" }]));
  const rackCount = (zone?: string) => (dc && zone ? racks.filter((r) => r.datacenter === dc.id && r.zone === zone).length : 0);
  const close = () => {
    setError(null);
    onClose();
  };
  return (
    <Dialog
      open={open}
      title={dc ? "데이터센터 수정" : "데이터센터 등록"}
      submitLabel={dc ? "저장" : "등록"}
      error={error}
      onClose={close}
      onSubmit={(data) => {
        const zones = rows.map((r) => r.name.trim()).filter(Boolean);
        const renames = Object.fromEntries(
          rows.filter((r) => r.original && r.name.trim() && r.name.trim() !== r.original).map((r) => [r.original!, r.name.trim()]),
        );
        const failed = saveDatacenter(id ?? null, { name: text(data, "name"), location: text(data, "location"), zones }, renames);
        if (failed) setError(failed);
        else close();
      }}
    >
      <FormRow label="이름">
        <input name="name" required maxLength={30} defaultValue={dc?.name} placeholder="예: 판교" autoFocus />
      </FormRow>
      <FormRow label="위치">
        <input name="location" maxLength={60} defaultValue={dc?.location} placeholder="예: 경기 성남" />
      </FormRow>
      <FormList
        label="구역"
        hint="Rack이 있는 구역은 이름만 바꿀 수 있고 지울 수 없습니다."
        addLabel="구역 추가"
        onAdd={() => setRows((rs) => [...rs, { key: Math.max(-1, ...rs.map((r) => r.key)) + 1, name: "" }])}
      >
        {rows.map((row, i) => {
          const used = rackCount(row.original);
          return (
            <FormListItem
              key={row.key}
              note={used ? `Rack ${used}` : undefined}
              removeLabel={`구역 ${i + 1} 지우기`}
              canRemove={!used && rows.length > 1}
              onRemove={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}
            >
              <input
                required
                maxLength={20}
                aria-label={`구역 ${i + 1}`}
                placeholder="예: A존"
                value={row.name}
                autoFocus={!row.original && i === rows.length - 1 && i > 0}
                onChange={(e) => {
                  setError(null);
                  setRows((rs) => rs.map((r) => (r.key === row.key ? { ...r, name: e.target.value } : r)));
                }}
              />
            </FormListItem>
          );
        })}
      </FormList>
    </Dialog>
  );
}

export function RackForm({ open, onClose, id }: Common & { id?: string }) {
  const rack = id ? rackOf(id) : undefined;
  const [error, setError] = useState<string | null>(null);
  const [dcId, setDcId] = useState(rack?.datacenter ?? datacenters[0]?.id ?? "");
  const zones = datacenterOf(dcId)?.zones ?? [];
  const close = () => {
    setError(null);
    onClose();
  };
  return (
    <Dialog
      open={open}
      title={rack ? `Rack ${rack.id} 수정` : "Rack 등록"}
      submitLabel={rack ? "저장" : "등록"}
      error={error}
      onClose={close}
      onSubmit={(data) => {
        const failed = saveRack(id ?? null, {
          id: rack?.id ?? text(data, "id"),
          datacenter: dcId,
          zone: text(data, "zone"),
          powerCapKw: Number(data.get("powerCapKw")),
          units: Number(data.get("units")),
        });
        if (failed) setError(failed);
        else close();
      }}
    >
      <FormRow label="Rack 이름" hint={rack ? "등록한 뒤에는 바꿀 수 없습니다." : "데이터센터 안에서 쓰는 Rack 번호입니다."}>
        <input
          name="id"
          required
          maxLength={12}
          pattern="[A-Za-z0-9\\-]+"
          title="영문, 숫자, 하이픈만 쓸 수 있습니다."
          defaultValue={rack?.id}
          disabled={!!rack}
          placeholder="예: R13"
          autoFocus={!rack}
        />
      </FormRow>
      <FormCols>
        <FormRow label="데이터센터">
          <select name="datacenter" required value={dcId} onChange={(e) => setDcId(e.target.value)}>
            {datacenters.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </FormRow>
        <FormRow label="구역">
          <select name="zone" required defaultValue={rack?.zone} key={dcId}>
            {zones.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </FormRow>
      </FormCols>
      <FormCols>
        <FormRow label="전력 용량 (kW)">
          <input name="powerCapKw" type="number" required min={1} max={200} step={0.1} defaultValue={rack?.powerCapKw ?? 24} />
        </FormRow>
        <FormRow label="높이 (U)">
          <input name="units" type="number" required min={1} max={60} step={1} defaultValue={rack ? unitsOf(rack) : 42} />
        </FormRow>
      </FormCols>
    </Dialog>
  );
}

/** Host 가 꽂힌 Rack 과 U 위치를 지정한다. */
export function HostPlaceForm({ open, onClose, host }: Common & { host: string }) {
  const current = hostOf(host);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setError(null);
    onClose();
  };
  return (
    <Dialog
      open={open}
      title={`${host} 위치 수정`}
      error={error}
      onClose={close}
      onSubmit={(data) => {
        const failed = placeHost(host, text(data, "rack"), Number(data.get("u")));
        if (failed) setError(failed);
        else close();
      }}
    >
      <FormRow label="Rack">
        <select name="rack" required defaultValue={current?.rack} autoFocus>
          {racks.map((r) => (
            <option key={r.id} value={r.id}>{`${datacenterOf(r.datacenter)?.name} ${r.zone} · ${r.id}`}</option>
          ))}
        </select>
      </FormRow>
      <FormRow label="시작 U 위치" hint="장비의 가장 아래 칸 번호입니다. 이 Host는 4U를 차지합니다.">
        <input name="u" type="number" required min={1} max={60} step={1} defaultValue={current?.u} />
      </FormRow>
    </Dialog>
  );
}

const kinds: { value: RackDevice["kind"]; label: string }[] = [
  { value: "switch", label: "스위치" },
  { value: "pdu", label: "PDU" },
  { value: "etc", label: "기타" },
];

/** 스위치, PDU 같은 Host 가 아닌 장비를 Rack 에 추가한다. */
export function DeviceForm({ open, onClose, rack }: Common & { rack: string }) {
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setError(null);
    onClose();
  };
  return (
    <Dialog
      open={open}
      title={`Rack ${rack} 장비 추가`}
      submitLabel="추가"
      error={error}
      onClose={close}
      onSubmit={(data) => {
        const failed = addDevice(rack, {
          label: text(data, "label"),
          kind: text(data, "kind") as RackDevice["kind"],
          u: Number(data.get("u")),
          size: Number(data.get("size")),
        });
        if (failed) setError(failed);
        else close();
      }}
    >
      <FormRow label="장비 이름" hint="GPU Host는 Host 상세의 위치 수정에서 배치합니다.">
        <input name="label" required maxLength={40} placeholder="예: tor-a11-3 · 100G Eth" autoFocus />
      </FormRow>
      <FormCols>
        <FormRow label="종류">
          <select name="kind" required>
            {kinds.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </FormRow>
        <FormRow label="시작 U 위치">
          <input name="u" type="number" required min={1} max={60} step={1} />
        </FormRow>
        <FormRow label="크기 (U)">
          <input name="size" type="number" required min={1} max={20} step={1} defaultValue={1} />
        </FormRow>
      </FormCols>
    </Dialog>
  );
}
