import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import companionImg from "./assets/companion.webp";
import {
Check, ChevronRight, Coins, Flame, Heart, Plus, Rocket, Shield, Sparkles,
Swords, Trash2, Wrench, Radar, Palette, Zap, Star, ClipboardList, History, Settings2,
} from "lucide-react";

const FIELDS = actionFields<typeof Actions>();
type State = ApiResponse<typeof api, "getState">;
type Task = State["tasks"][number];

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const TIERS = [
  { min: 0, name: "初识", lines: [
    "{c}，系统自检完成。{m} 随时可以出击，先从今天的第一项任务开始吧。",
    "报告{c}：动力炉运转正常。完成任务能为我补充点数，也能……让我更了解你。",
    "驾驶舱已就绪。别紧张，{c}，我们一步一步来。",
  ]},
  { min: 10, name: "信赖", lines: [
    "{c}，你最近出击很稳定呢。{m} 的状态也跟着好起来了。",
    "看到你完成任务的样子，我的传感器都会亮起来。继续保持，{c}！",
    "有你在驾驶舱里，我就不怕任何难关了，{c}。",
  ]},
  { min: 30, name: "亲近", lines: [
    "{c}，今天也一起努力吧！累了就靠在驾驶座上休息，我守着你。",
    "嘿嘿，{m} 的涂装是不是越来越帅了？这都是{c}的功劳哦。",
    "不管任务多难，只要{c}在，我的出力就能超过 120%！",
  ]},
  { min: 60, name: "羁绊", lines: [
    "{c}，我们已经是最佳搭档了。你的每一个目标，我都想陪你实现。",
    "同步率持续上升……这大概就是羁绊的力量吧，{c}。",
    "出击前先击个掌！今天的{c}也一定没问题。",
  ]},
  { min: 100, name: "共鸣", lines: [
    "{c}，心跳和引擎声已经同频了。我们是彼此最强的武器。",
    "无论去多远的星海，我都会陪在{c}身边。这是约定哦。",
    "{m} 全系统共鸣中——因为有{c}，我无所不能。",
  ]},
];

function tierFor(affection: number) {
  let idx = 0;
  TIERS.forEach((t, i) => { if (affection >= t.min) idx = i; });
  const tier = TIERS[idx]!;
  const next = TIERS[idx + 1];
  return { tier, next, progress: next ? (affection - tier.min) / (next.min - tier.min) : 1 };
}

const EQUIP_ICONS: Record<string, typeof Zap> = {
  core: Zap, armor: Shield, weapon: Swords, thruster: Rocket, sensor: Radar, paint: Palette,
};
const CATEGORIES = ["日常", "工作", "学习", "健康", "创作", "其他"];
const DIFF_LABEL = ["", "简单", "普通", "攻坚"];

export function App() {
  const dateKey = useMemo(todayKey, []);
  const queryClient = useQueryClient();
  const stateQ = useQuery({ queryKey: ["state", dateKey], queryFn: () => api.getState({ dateKey }) });
  const [tab, setTab] = useState<"tasks" | "equip" | "log">("tasks");
  const [toast, setToast] = useState("");
  const [lineIdx, setLineIdx] = useState(0);

  const applyState = (s: State) => queryClient.setQueryData(["state", dateKey], s);
  const showToast = (msg: string) => { setToast(msg); window.setTimeout(() => setToast(""), 2600); };

  const toggle = useMutation({
    mutationFn: (id: number) => api.toggleComplete({ id, dateKey }),
    onSuccess: (r) => {
      applyState(r.state);
      if (r.action === "completed") {
        showToast(r.leveledUp ? `🎉 升级！Lv.${r.state.profile.level}　+${r.gained.points} 点数 · 好感 +${r.gained.affection}` : `任务完成 +${r.gained.points} 点数 · 好感 +${r.gained.affection} · 经验 +${r.gained.exp}`);
        setLineIdx((i) => i + 1);
      } else showToast("已撤销完成，奖励已回收");
    },
    onError: (e) => showToast(`操作失败：${e.message}`),
  });
  const upgrade = useMutation({
    mutationFn: (key: string) => api.upgradeEquip({ key, dateKey }),
    onSuccess: (r) => { applyState(r.state); showToast(r.ok ? `🔧 ${r.message}` : r.message); },
    onError: (e) => showToast(`升级失败：${e.message}`),
  });

  if (stateQ.isPending) return <Shell><p className="py-20 text-center text-[var(--dim)]">驾驶舱启动中…</p></Shell>;
  if (stateQ.error || !stateQ.data) return (
    <Shell><div className="py-20 text-center">
      <p className="text-[var(--dim)]">驾驶舱连接失败</p>
      <button className="mt-4 rounded-lg bg-[var(--accent)] px-5 py-2 font-bold text-[var(--on-accent)]" onClick={() => stateQ.refetch()}>重试</button>
    </div></Shell>
  );

  const s = stateQ.data;
  if (!s.profile.onboarded) return <Shell><Onboarding dateKey={dateKey} onDone={applyState} /></Shell>;

  const { tier, next, progress } = tierFor(s.profile.affection);
  const allDone = s.stats.todayTotal > 0 && s.stats.todayDone === s.stats.todayTotal;
  const rawLine = allDone
    ? `今日任务全部完成！{c}太厉害了，{m} 全系统状态绝佳，今晚好好休息吧。`
    : tier.lines[lineIdx % tier.lines.length]!;
  const line = rawLine.replaceAll("{c}", s.profile.commanderName).replaceAll("{m}", s.profile.mechName);

  return (
    <Shell>
      {/* Hero / cockpit */}
      <section className="hud relative overflow-hidden border border-[var(--border)] bg-[var(--surface2)]">
        <img src={companionImg} alt={`${s.profile.companionName}与机甲${s.profile.mechName}`} className="h-[340px] w-full object-cover object-top sm:h-[420px]" />
        <div className="absolute inset-x-0 top-0 flex items-start justify-between p-3">
          <div className="rounded bg-black/55 px-2.5 py-1.5 text-white backdrop-blur">
            <p className="mono text-[10px] tracking-widest text-cyan-300">MECH // {s.profile.mechName}</p>
            <p className="text-sm font-bold">{s.profile.companionName} <span className="mono text-cyan-300">Lv.{s.profile.level}</span></p>
          </div>
          <div className="flex gap-1.5">
            <span className="mono flex items-center gap-1 rounded bg-black/55 px-2 py-1.5 text-xs font-bold text-amber-300 backdrop-blur"><Coins size={13} />{s.profile.points}</span>
            <span className="mono flex items-center gap-1 rounded bg-black/55 px-2 py-1.5 text-xs font-bold text-orange-300 backdrop-blur"><Flame size={13} />{s.stats.streak}天</span>
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent p-3 pt-10 text-white">
          <button type="button" aria-label="换一句台词" onClick={() => setLineIdx((i) => i + 1)} className="block w-full text-left">
            <p className="flex items-center gap-1.5 text-xs font-bold text-cyan-300"><Heart size={13} /> 好感 · {tier.name} <span className="mono">{s.profile.affection}</span>{next && <span className="font-normal text-white/60">距「{next.name}」还差 {next.min - s.profile.affection}</span>}</p>
            <p className="mt-1 text-[15px] leading-relaxed">「{line}」</p>
            <p className="mt-0.5 text-[11px] text-white/50">点一下换一句</p>
          </button>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <Meter label={`好感 ${tier.name}`} value={progress} color="#f472b6" />
            <Meter label={`经验 Lv.${s.profile.level} → ${s.profile.level + 1}`} value={s.profile.expInLevel / s.profile.expNext} color="#22d3ee" />
          </div>
        </div>
      </section>

      {/* Today summary */}
      <section className="mt-3 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
        <div>
          <p className="text-sm font-bold">今日出击进度</p>
          <p className="text-xs text-[var(--dim)]">{dateKey} · 累计完成 {s.stats.totalDone} 次</p>
        </div>
        <p className="mono text-2xl font-black text-[var(--accent)]">{s.stats.todayDone}<span className="text-base text-[var(--dim)]">/{s.stats.todayTotal}</span></p>
      </section>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface)]">
        <div className="h-full rounded-full bg-[var(--accent)] transition-all" style={{ width: `${s.stats.todayTotal ? (s.stats.todayDone / s.stats.todayTotal) * 100 : 0}%` }} />
      </div>

      {/* Tabs */}
      <nav className="sticky top-0 z-10 mt-4 grid grid-cols-3 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1" aria-label="驾驶舱分区">
        {([["tasks", "今日任务", ClipboardList], ["equip", "装备养成", Wrench], ["log", "记录档案", History]] as const).map(([key, label, Icon]) => (
          <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab === key}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-bold ${tab === key ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--dim)]"}`}>
            <Icon size={15} />{label}
          </button>
        ))}
      </nav>

      {tab === "tasks" && (
        <TasksTab s={s} dateKey={dateKey} applyState={applyState} showToast={showToast}
          onToggle={(id) => toggle.mutate(id)} toggling={toggle.isPending} />
      )}
      {tab === "equip" && (
        <section className="mt-4">
          <p className="text-sm text-[var(--dim)]">用完成任务得来的点数强化 {s.profile.mechName}，每件装备最高 Lv.5。当前点数 <span className="mono font-bold text-[var(--accent2)]">{s.profile.points}</span></p>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            {s.equipment.map((e) => {
              const Icon = EQUIP_ICONS[e.key] ?? Sparkles;
              const afford = e.nextCost !== null && s.profile.points >= e.nextCost;
              return (
                <article key={e.key} className="hud border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="flex items-center justify-between">
                    <span className="grid h-10 w-10 place-items-center rounded-lg bg-[var(--surface2)] text-[var(--accent)]"><Icon size={20} /></span>
                    <span className="mono text-xs font-bold text-[var(--accent)]">Lv.{e.level}</span>
                  </div>
                  <h3 className="mt-2 text-sm font-bold">{e.name}</h3>
                  <p className="text-[11px] text-[var(--dim)]">{e.slot} · {e.desc}</p>
                  <div className="mt-2 flex gap-1" aria-label={`${e.name}等级 ${e.level}/${e.maxLevel}`}>
                    {Array.from({ length: e.maxLevel }).map((_, i) => (
                      <span key={i} className={`h-1.5 flex-1 rounded ${i < e.level ? "bg-[var(--accent2)]" : "bg-[var(--border)]"}`} />
                    ))}
                  </div>
                  <button type="button" disabled={e.nextCost === null || upgrade.isPending}
                    onClick={() => upgrade.mutate(e.key)}
                    aria-label={e.nextCost === null ? `${e.name}已满级` : `升级${e.name}，消耗${e.nextCost}点数`}
                    className={`mt-3 w-full rounded-lg py-2 text-sm font-bold ${e.nextCost === null ? "bg-[var(--surface2)] text-[var(--dim)]" : afford ? "bg-[var(--accent2)] text-white" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                    {e.nextCost === null ? "已满级 MAX" : `升级 · ${e.nextCost} 点`}
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}
      {tab === "log" && <LogTab s={s} dateKey={dateKey} applyState={applyState} showToast={showToast} />}

      {toast && (
        <div role="status" className="fixed inset-x-4 bottom-safe-offset-4 z-20 mx-auto max-w-md rounded-xl bg-[var(--accent)] px-4 py-3 text-center text-sm font-bold text-[var(--on-accent)] shadow-lg">{toast}</div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto max-w-2xl px-3 pb-safe pt-3 sm:px-4"><div className="pb-16">{children}</div></main>
    </div>
  );
}

function Meter({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <p className="text-[11px] text-white/75">{label}</p>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/20">
        <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, value * 100)}%`, background: color }} />
      </div>
    </div>
  );
}

function Onboarding({ dateKey, onDone }: { dateKey: string; onDone: (s: State) => void }) {
  const [commander, setCommander] = useState("");
  const [mech, setMech] = useState("");
  const [companion, setCompanion] = useState("");
  const [examples, setExamples] = useState(true);
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => api.saveProfile({
      commanderName: commander.trim() || "指挥官",
      mechName: mech.trim() || "苍蓝一号",
      companionName: companion.trim() || "小蓝",
      loadExamples: examples, dateKey,
    }),
    onSuccess: onDone,
    onError: (e) => setError(`保存失败：${e.message}`),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); setError(""); save.mutate(); };
  const inputCls = "w-full rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 text-[var(--text)] outline-none focus:border-[var(--accent)]";
  return (
    <div>
      <section className="hud relative overflow-hidden border border-[var(--border)]">
        <img src={companionImg} alt="机甲伙伴立绘" className="h-[230px] w-full object-cover object-top sm:h-[320px]" />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-4 pt-12 text-white">
          <p className="mono text-[11px] tracking-widest text-cyan-300">PILOT REGISTRATION</p>
          <h1 className="mt-1 text-2xl font-black">登记你的驾驶舱</h1>
          <p className="mt-1 text-sm text-white/80">给指挥官、机体和伙伴起个名字，完成每日任务攒点数、升好感、强化装备。</p>
        </div>
      </section>
      <form onSubmit={submit} className="mt-4 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <label className="block text-sm font-bold">指挥官称呼
          <input {...FIELDS.saveProfile.commanderName} aria-label="指挥官称呼" className={`${inputCls} mt-1`} placeholder="如：阿澈（留空默认「指挥官」）" value={commander} onChange={(e) => setCommander(e.target.value)} />
        </label>
        <label className="block text-sm font-bold">机体名称
          <input {...FIELDS.saveProfile.mechName} aria-label="机体名称" className={`${inputCls} mt-1`} placeholder="如：苍蓝一号" value={mech} onChange={(e) => setMech(e.target.value)} />
        </label>
        <label className="block text-sm font-bold">伙伴名称
          <input {...FIELDS.saveProfile.companionName} aria-label="伙伴名称" className={`${inputCls} mt-1`} placeholder="如：小蓝" value={companion} onChange={(e) => setCompanion(e.target.value)} />
        </label>
        <label className="flex items-center justify-between rounded-lg bg-[var(--surface2)] px-3 py-2.5 text-sm font-bold">
          载入示例任务（之后可一键清空）
          <input type="checkbox" aria-label="载入示例任务" checked={examples} onChange={(e) => setExamples(e.target.checked)} className="h-5 w-5 accent-cyan-500" />
        </label>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button type="submit" disabled={save.isPending} className="flex w-full items-center justify-center gap-1 rounded-lg bg-[var(--accent)] py-3 font-black text-[var(--on-accent)]">
          {save.isPending ? "启动中…" : <>启动驾驶舱 <ChevronRight size={17} /></>}
        </button>
      </form>
    </div>
  );
}

function TasksTab({ s, dateKey, applyState, showToast, onToggle, toggling }: {
  s: State; dateKey: string; applyState: (s: State) => void; showToast: (m: string) => void;
  onToggle: (id: number) => void; toggling: boolean;
}) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("日常");
  const [difficulty, setDifficulty] = useState(1);
  const [daily, setDaily] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);

  const add = useMutation({
    mutationFn: () => api.addTask({ title: title.trim(), category, difficulty, daily, dateKey }),
    onSuccess: (st) => { applyState(st); setTitle(""); setShowForm(false); showToast("新任务已加入作战清单"); },
    onError: (e) => setError(`添加失败：${e.message}`),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteTask({ id, dateKey }),
    onSuccess: (st) => { applyState(st); showToast("任务已删除"); },
    onError: (e) => showToast(`删除失败：${e.message}`),
  });
  const clearEx = useMutation({
    mutationFn: () => api.clearExamples({ dateKey }),
    onSuccess: (st) => { applyState(st); showToast("示例任务已清空"); },
    onError: (e) => showToast(`清空失败：${e.message}`),
  });
  const loadEx = useMutation({
    mutationFn: () => api.loadExamples({ dateKey }),
    onSuccess: (st) => { applyState(st); showToast("示例任务已载入"); },
    onError: (e) => showToast(`载入失败：${e.message}`),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { setError("先写下任务内容"); return; }
    setError(""); add.mutate();
  };

  return (
    <section className="mt-4">
      <div className="space-y-2">
        {s.tasks.map((t) => <TaskCard key={t.id} t={t} onToggle={() => onToggle(t.id)} onDelete={() => del.mutate(t.id)} busy={toggling} />)}
        {s.tasks.length === 0 && (
          <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-6 text-center">
            <p className="font-bold">作战清单是空的</p>
            <p className="mt-1 text-sm text-[var(--dim)]">添加你的第一项任务，或先载入示例看看玩法。</p>
            <button type="button" onClick={() => loadEx.mutate()} className="mt-3 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--on-accent)]">载入示例任务</button>
          </div>
        )}
      </div>

      {s.stats.exampleCount > 0 && (
        <button type="button" onClick={() => clearEx.mutate()} className="mt-3 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 text-sm font-bold text-[var(--dim)]">
          清空示例任务（{s.stats.exampleCount} 条）
        </button>
      )}

      {!showForm ? (
        <button type="button" onClick={() => setShowForm(true)} className="mt-3 flex w-full items-center justify-center gap-1 rounded-xl bg-[var(--accent)] py-3 font-black text-[var(--on-accent)]">
          <Plus size={18} /> 新增任务
        </button>
      ) : (
        <form onSubmit={submit} className="mt-3 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <label className="block text-sm font-bold">任务内容
            <input {...FIELDS.addTask.title} aria-label="任务内容" autoFocus className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 outline-none focus:border-[var(--accent)]"
              placeholder="如：写完周报 / 跑步 3 公里" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <div>
            <p className="text-sm font-bold">分类</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}
                  className={`rounded-full px-3 py-1.5 text-sm font-bold ${category === c ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>{c}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-sm font-bold">难度（奖励随难度提升）</p>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {[1, 2, 3].map((d) => (
                <button key={d} type="button" aria-pressed={difficulty === d} onClick={() => setDifficulty(d)}
                  className={`rounded-lg py-2 text-sm font-bold ${difficulty === d ? "bg-[var(--accent2)] text-white" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                  {DIFF_LABEL[d]}<span className="mono block text-[11px] font-normal">{[10, 20, 35][d - 1]} 点</span>
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center justify-between rounded-lg bg-[var(--surface2)] px-3 py-2.5 text-sm font-bold">
            每日重复（关掉则为一次性任务）
            <input type="checkbox" aria-label="每日重复" checked={daily} onChange={(e) => setDaily(e.target.checked)} className="h-5 w-5 accent-cyan-500" />
          </label>
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={add.isPending} className="flex-1 rounded-lg bg-[var(--accent)] py-2.5 font-black text-[var(--on-accent)]">{add.isPending ? "添加中…" : "加入清单"}</button>
            <button type="button" onClick={() => setShowForm(false)} className="rounded-lg bg-[var(--surface2)] px-4 py-2.5 font-bold text-[var(--dim)]">取消</button>
          </div>
        </form>
      )}
      <p className="mt-3 text-center text-xs text-[var(--dim)]">每日任务次日自动重置；点已完成的任务可撤销并回收奖励。</p>
    </section>
  );
}

function TaskCard({ t, onToggle, onDelete, busy }: { t: Task; onToggle: () => void; onDelete: () => void; busy: boolean }) {
  return (
    <article className={`hud flex items-center gap-3 border p-3 ${t.doneToday ? "border-[var(--accent)] bg-[var(--surface2)] opacity-80" : "border-[var(--border)] bg-[var(--surface)]"}`}>
      <button type="button" disabled={busy} onClick={onToggle}
        aria-label={t.doneToday ? `撤销完成：${t.title}` : `完成任务：${t.title}`}
        className={`grid h-11 w-11 shrink-0 place-items-center rounded-lg border-2 ${t.doneToday ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]" : "border-[var(--border)] text-transparent"}`}>
        <Check size={22} strokeWidth={3} />
      </button>
      <div className="min-w-0 flex-1">
        <p className={`font-bold leading-snug ${t.doneToday ? "line-through" : ""}`}>{t.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--dim)]">
          <span>{t.category}</span>
          <span className="flex items-center gap-0.5 text-[var(--accent2)]">{Array.from({ length: t.difficulty }).map((_, i) => <Star key={i} size={10} fill="currentColor" />)}{DIFF_LABEL[t.difficulty]}</span>
          <span>{t.daily ? "每日" : "一次性"}</span>
          {t.isExample && <span className="rounded bg-[var(--surface2)] px-1">示例</span>}
        </p>
        <p className="mono mt-0.5 text-[11px] text-[var(--accent)]">+{t.points} 点 · 好感 +{t.affection} · 经验 +{t.exp}</p>
      </div>
      <button type="button" onClick={onDelete} aria-label={`删除任务：${t.title}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[var(--dim)]">
        <Trash2 size={16} />
      </button>
    </article>
  );
}

function LogTab({ s, dateKey, applyState, showToast }: {
  s: State; dateKey: string; applyState: (s: State) => void; showToast: (m: string) => void;
}) {
  const [commander, setCommander] = useState(s.profile.commanderName);
  const [mech, setMech] = useState(s.profile.mechName);
  const [companion, setCompanion] = useState(s.profile.companionName);
  const [confirmReset, setConfirmReset] = useState(false);
  const save = useMutation({
    mutationFn: () => api.saveProfile({ commanderName: commander.trim() || "指挥官", mechName: mech.trim() || "苍蓝一号", companionName: companion.trim() || "小蓝", loadExamples: false, dateKey }),
    onSuccess: (st) => { applyState(st); showToast("档案已更新"); },
    onError: (e) => showToast(`保存失败：${e.message}`),
  });
  const reset = useMutation({
    mutationFn: () => api.resetAll({ dateKey }),
    onSuccess: (st) => { applyState(st); showToast("已清空全部数据"); },
    onError: (e) => showToast(`清空失败：${e.message}`),
  });
  const inputCls = "w-full rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 outline-none focus:border-[var(--accent)]";
  return (
    <section className="mt-4 space-y-4">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[["连续出击", `${s.stats.streak} 天`], ["累计完成", `${s.stats.totalDone} 次`], ["伙伴等级", `Lv.${s.profile.level}`]].map(([k, v]) => (
          <div key={k} className="hud border border-[var(--border)] bg-[var(--surface)] py-3">
            <p className="mono text-lg font-black text-[var(--accent)]">{v}</p>
            <p className="text-[11px] text-[var(--dim)]">{k}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <h2 className="flex items-center gap-1.5 font-black"><History size={16} /> 出击记录</h2>
        {s.log.length === 0 ? <p className="mt-2 text-sm text-[var(--dim)]">还没有完成记录，去完成第一项任务吧。</p> : (
          <ul className="mt-2 divide-y divide-[var(--border)]">
            {s.log.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 truncate">{l.title}</span>
                <span className="mono shrink-0 text-xs text-[var(--dim)]">{l.dateKey} · +{l.points}点</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <h2 className="flex items-center gap-1.5 font-black"><Settings2 size={16} /> 档案设置</h2>
        <label className="block text-sm font-bold">指挥官称呼<input {...FIELDS.saveProfile.commanderName} aria-label="指挥官称呼" className={`${inputCls} mt-1`} value={commander} onChange={(e) => setCommander(e.target.value)} /></label>
        <label className="block text-sm font-bold">机体名称<input {...FIELDS.saveProfile.mechName} aria-label="机体名称" className={`${inputCls} mt-1`} value={mech} onChange={(e) => setMech(e.target.value)} /></label>
        <label className="block text-sm font-bold">伙伴名称<input {...FIELDS.saveProfile.companionName} aria-label="伙伴名称" className={`${inputCls} mt-1`} value={companion} onChange={(e) => setCompanion(e.target.value)} /></label>
        <button type="submit" disabled={save.isPending} className="w-full rounded-lg bg-[var(--accent)] py-2.5 font-black text-[var(--on-accent)]">保存档案</button>
      </form>

      <div className="rounded-xl border border-red-900/50 bg-[var(--surface)] p-4">
        <h2 className="font-black text-red-400">危险区</h2>
        <p className="mt-1 text-sm text-[var(--dim)]">清空全部任务、点数、好感、装备与记录，回到首次设置。</p>
        {!confirmReset ? (
          <button type="button" onClick={() => setConfirmReset(true)} className="mt-3 w-full rounded-lg border border-red-500/60 py-2.5 font-bold text-red-400">清空全部数据</button>
        ) : (
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => reset.mutate()} disabled={reset.isPending} className="flex-1 rounded-lg bg-red-600 py-2.5 font-black text-white">确认清空</button>
            <button type="button" onClick={() => setConfirmReset(false)} className="flex-1 rounded-lg bg-[var(--surface2)] py-2.5 font-bold">取消</button>
          </div>
        )}
      </div>
    </section>
  );
}
