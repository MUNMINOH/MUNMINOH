import { useState } from "react";
import { Link } from "react-router-dom";
import { IMPORT_EXTRA, type ImportField, MEMBER_FIELDS } from "../../shared/constants";
import { decodeText, guessField, parseCsv } from "../../shared/normalize";
import { useApp } from "../App";
import { api } from "../api";

type Result = { row: number; action: "create" | "update" | "error"; error?: string; warnings: string[] };
type Summary = { create: number; update: number; error: number };
const FIELDS = [...MEMBER_FIELDS, ...IMPORT_EXTRA];
const CHUNK = 100;

// 기존 프로그램(스데반·오직·미니스트리·디바인 등)에서 내보낸 엑셀을 CSV 로 저장해 올립니다.
// shortcut: xlsx 는 아직 못 읽습니다 (엑셀에서 "다른 이름으로 저장 → CSV"). 업체별 내보내기 견본을 받으면 xlsx·전용 형식을 붙입니다.
export default function Import() {
  const { reload, reloadGroups } = useApp();
  const [fileName, setFileName] = useState("");
  const [table, setTable] = useState<string[][]>([]);
  const [map, setMap] = useState<(ImportField | "")[]>([]);
  const [preview, setPreview] = useState<{ results: Result[]; summary: Summary } | null>(null);
  const [done, setDone] = useState<Summary | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  const head = table[0] ?? [];
  const body = table.slice(1);

  const onFile = async (f: File | undefined) => {
    setErr(""), setPreview(null), setDone(null);
    if (!f) return;
    if (/\.xlsx?$/i.test(f.name)) return setErr("엑셀 파일(.xlsx)은 아직 못 읽어요. 엑셀에서 [다른 이름으로 저장 → CSV]로 저장해 올려 주세요.");
    const rows = parseCsv(decodeText(new Uint8Array(await f.arrayBuffer())));
    if (rows.length < 2) return setErr("머리글과 성도 줄이 있는 파일인지 확인해 주세요");
    setFileName(f.name);
    setTable(rows);
    const used = new Set<string>();
    setMap(rows[0].map((h) => {
      const g = guessField(h);
      if (!g || used.has(g)) return "";
      used.add(g);
      return g;
    }));
  };

  const records = () =>
    body.map((r, i) => {
      const o: Record<string, string | number> = { __row: i + 2 };
      map.forEach((f, col) => f && (o[f] = r[col] ?? ""));
      return o;
    });

  const check = async () => {
    setErr(""), setBusy("확인하는 중…");
    try {
      if (!map.includes("name")) throw new Error("'이름' 열을 골라 주세요");
      setPreview(await api.post("/import", { rows: records(), dryRun: true, fileName }));
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy("");
  };

  const commit = async () => {
    setErr("");
    const ok = new Set(preview!.results.filter((r) => r.action !== "error").map((r) => r.row));
    const rows = records().filter((r) => ok.has(r.__row as number));
    const total: Summary = { create: 0, update: 0, error: 0 };
    try {
      for (let i = 0; i < rows.length; i += CHUNK) {
        setBusy(`저장하는 중… ${Math.min(i + CHUNK, rows.length)} / ${rows.length}`);
        const r = await api.post<{ summary: Summary }>("/import", { rows: rows.slice(i, i + CHUNK), dryRun: false, fileName });
        for (const k of ["create", "update", "error"] as const) total[k] += r.summary[k];
      }
      setDone(total);
      await Promise.all([reload(), reloadGroups()]);
    } catch (e) {
      setErr(`${(e as Error).message} (저장된 줄까지는 반영됐어요. 같은 파일을 다시 올리면 이어서 갱신돼요)`);
    }
    setBusy("");
  };

  return (
    <section>
      <h2>기존 교적 가져오기</h2>
      <div className="card">
        <p>쓰시던 프로그램에서 교적을 엑셀로 내보낸 뒤, <b>CSV로 저장</b>해 올려 주세요. 같은 파일을 여러 번 올려도 같은 성도는 새로 생기지 않고 갱신돼요 (교적번호 → 이름+생년월일 → 이름+전화 순으로 찾아요).</p>
        <input type="file" accept=".csv,text/csv,.xlsx,.xls" onChange={(e) => onFile(e.target.files?.[0])} aria-label="CSV 파일" />
      </div>
      {err && <p className="error" role="alert">{err}</p>}
      {head.length > 0 && !done && (
        <div className="card">
          <h3>1. 열 맞추기 <span className="muted small">{fileName} · {body.length}줄</span></h3>
          <div className="scroll">
            <table>
              <thead>
                <tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr>
                <tr>
                  {head.map((_, i) => (
                    <th key={i}>
                      <select value={map[i] ?? ""} onChange={(e) => setMap(map.map((x, j) => (j === i ? (e.target.value as ImportField) : x)))} aria-label={`${head[i]} 열`}>
                        <option value="">(안 씀)</option>
                        {FIELDS.map((f) => <option key={f.id} value={f.id} disabled={map.includes(f.id) && map[i] !== f.id}>{f.label}</option>)}
                      </select>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {body.slice(0, 5).map((r, i) => <tr key={i}>{head.map((_, j) => <td key={j}>{r[j]}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
          <button className="primary" onClick={check} disabled={!!busy}>2. 미리 확인</button>
        </div>
      )}
      {preview && !done && (
        <div className="card">
          <h3>3. 확인 결과</h3>
          <p>새로 등록 <b>{preview.summary.create}</b>명 · 기존 성도 갱신 <b>{preview.summary.update}</b>명 · 건너뛸 줄 <b className={preview.summary.error ? "red" : ""}>{preview.summary.error}</b>줄</p>
          {preview.results.some((r) => r.error || r.warnings.length) && (
            <ul className="plain small scroll-y">
              {preview.results.filter((r) => r.error || r.warnings.length).map((r) => (
                <li key={r.row} className={r.error ? "red" : ""}>{r.row}번째 줄: {r.error ?? r.warnings.join(" / ")}</li>
              ))}
            </ul>
          )}
          <button className="primary" onClick={commit} disabled={!!busy || preview.summary.create + preview.summary.update === 0}>
            4. 가져오기 ({preview.summary.create + preview.summary.update}명)
          </button>
        </div>
      )}
      {busy && <p className="notice" role="status">{busy}</p>}
      {done && (
        <div className="card">
          <h3>가져오기를 마쳤어요</h3>
          <p>새로 등록 {done.create}명 · 갱신 {done.update}명</p>
          <Link className="button primary" to="/">교적 보기</Link>
        </div>
      )}
    </section>
  );
}
