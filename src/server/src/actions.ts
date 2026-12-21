import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq, and } from "drizzle-orm";
import * as schema from "./schema";

const REWARDS: Record<number, { points: number; affection: number; exp: number }> = {
  1: { points: 10, affection: 2, exp: 10 },
  2: { points: 20, affection: 4, exp: 22 },
  3: { points: 35, affection: 7, exp: 40 },
};

export const EQUIP_CATALOG = [
  { key: "core", name: "核心动力炉", slot: "动力", desc: "输出功率提升，机体反应更敏捷", base: 30 },
  { key: "armor", name: "复合装甲", slot: "防御", desc: "外层装甲加厚，抗冲击能力增强", base: 40 },
  { key: "weapon", name: "武器系统", slot: "火力", desc: "光束与实弹模块同步升级", base: 60 },
  { key: "thruster", name: "矢量推进器", slot: "机动", desc: "推进效率提升，转向更灵活", base: 45 },
  { key: "sensor", name: "传感阵列", slot: "感知", desc: "雷达与光学传感范围扩大", base: 35 },
  { key: "paint", name: "专属涂装", slot: "外观", desc: "为机体换上专属配色与纹章", base: 25 },
] as const;

const EXAMPLES = [
  { title: "晨间整备：整理桌面 10 分钟", category: "日常", difficulty: 1 },
  { title: "体能训练：运动 20 分钟", category: "健康", difficulty: 2 },
  { title: "学习模块：专注学习 30 分钟", category: "学习", difficulty: 2 },
  { title: "补给检查：喝够水、按时吃饭", category: "健康", difficulty: 1 },
  { title: "任务复盘：写下今天 3 件完成的事", category: "日常", difficulty: 1 },
  { title: "攻坚作战：推进一件拖延的大事", category: "工作", difficulty: 3 },
];

async function ensureProfile(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
  if (rows[0]) return rows[0];
  const [row] = await db.insert(schema.profile).values({ id: 1 }).returning();
  if (!row) throw new Error("初始化失败");
  return row;
}

async function insertExamples(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const existing = await db.select().from(schema.tasks).where(eq(schema.tasks.isExample, 1));
  if (existing.length) return 0;
  for (const e of EXAMPLES) {
    await db.insert(schema.tasks).values({ ...e, daily: 1, isExample: 1 });
  }
  return EXAMPLES.length;
}

const stateResponse = z.object({
  profile: z.object({
    commanderName: z.string(), mechName: z.string(), companionName: z.string(),
    points: z.number(), affection: z.number(), exp: z.number(), onboarded: z.boolean(),
    level: z.number(), expInLevel: z.number(), expNext: z.number(),
  }),
  tasks: z.array(z.object({
    id: z.number(), title: z.string(), category: z.string(), difficulty: z.number(),
    daily: z.boolean(), isExample: z.boolean(), doneToday: z.boolean(),
    points: z.number(), affection: z.number(), exp: z.number(),
  })),
  equipment: z.array(z.object({
    key: z.string(), name: z.string(), slot: z.string(), desc: z.string(),
    level: z.number(), maxLevel: z.number(), nextCost: z.number().nullable(),
  })),
  log: z.array(z.object({ id: z.number(), title: z.string(), dateKey: z.string(), points: z.number() })),
  stats: z.object({ todayDone: z.number(), todayTotal: z.number(), totalDone: z.number(), streak: z.number(), exampleCount: z.number() }),
});

async function buildState(ctx: Ctx, dateKey: string): Promise<z.infer<typeof stateResponse>> {
  const db = ctx.db<typeof schema>();
  const p = await ensureProfile(ctx);
  const taskRows = await db.select().from(schema.tasks).where(eq(schema.tasks.archived, 0)).orderBy(asc(schema.tasks.id));
  const comps = await db.select().from(schema.completions).orderBy(desc(schema.completions.id));
  const todayIds = new Set(comps.filter((c) => c.dateKey === dateKey).map((c) => c.taskId));
  const equipRows = await db.select().from(schema.equipment);
  const equipMap = new Map(equipRows.map((e) => [e.equipKey, e.level]));

  const dates = [...new Set(comps.map((c) => c.dateKey))].sort().reverse();
  let streak = 0;
  const cursor = new Date(`${dateKey}T00:00:00`);
  if (!dates.includes(dateKey)) cursor.setDate(cursor.getDate() - 1);
  for (;;) {
    const k = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`;
    if (dates.includes(k)) { streak++; cursor.setDate(cursor.getDate() - 1); } else break;
  }

  return {
    profile: {
      commanderName: p.commanderName, mechName: p.mechName, companionName: p.companionName,
      points: p.points, affection: p.affection, exp: p.exp, onboarded: p.onboarded === 1,
      level: Math.floor(p.exp / 100) + 1, expInLevel: p.exp % 100, expNext: 100,
    },
    tasks: taskRows.map((t) => {
      const r = REWARDS[t.difficulty] ?? REWARDS[1]!;
      return {
        id: t.id, title: t.title, category: t.category, difficulty: t.difficulty,
        daily: t.daily === 1, isExample: t.isExample === 1, doneToday: todayIds.has(t.id),
        points: r.points, affection: r.affection, exp: r.exp,
      };
    }),
    equipment: EQUIP_CATALOG.map((e) => {
      const level = equipMap.get(e.key) ?? 0;
      return { key: e.key, name: e.name, slot: e.slot, desc: e.desc, level, maxLevel: 5, nextCost: level >= 5 ? null : e.base * (level + 1) };
    }),
    log: comps.slice(0, 30).map((c) => ({ id: c.id, title: c.title, dateKey: c.dateKey, points: c.points })),
    stats: {
      todayDone: taskRows.filter((t) => todayIds.has(t.id)).length,
      todayTotal: taskRows.length,
      totalDone: comps.length,
      streak,
      exampleCount: taskRows.filter((t) => t.isExample === 1).length,
    },
  };
}

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const Actions = {
  getState: defineAction({
    description: "读取指挥官档案、今日任务、装备与完成记录。",
    request: z.object({ dateKey }),
    response: stateResponse,
    async handler(ctx, args) { return buildState(ctx, args.dateKey); },
  }),

  saveProfile: defineAction({
    description: "保存指挥官、机体与伙伴名称，可同时载入示例任务。",
    request: z.object({
      commanderName: z.string().trim().min(1, "请填写指挥官称呼").max(20),
      mechName: z.string().trim().min(1, "请填写机体名称").max(20),
      companionName: z.string().trim().min(1, "请填写伙伴名称").max(20),
      loadExamples: z.boolean().default(false),
      dateKey,
    }),
    response: stateResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await ensureProfile(ctx);
      await db.update(schema.profile).set({
        commanderName: args.commanderName, mechName: args.mechName,
        companionName: args.companionName, onboarded: 1,
      }).where(eq(schema.profile.id, 1));
      if (args.loadExamples) await insertExamples(ctx);
      ctx.invalidateQueries();
      return buildState(ctx, args.dateKey);
    },
  }),

  addTask: defineAction({
    description: "新增一条每日或一次性任务。",
    request: z.object({
      title: z.string().trim().min(1, "任务内容不能为空").max(60),
      category: z.string().trim().min(1).max(10),
      difficulty: z.number().int().min(1).max(3),
      daily: z.boolean(),
      dateKey,
    }),
    response: stateResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.insert(schema.tasks).values({
        title: args.title, category: args.category, difficulty: args.difficulty,
        daily: args.daily ? 1 : 0, isExample: 0,
      });
      ctx.invalidateQueries();
      return buildState(ctx, args.dateKey);
    },
  }),

  deleteTask: defineAction({
    description: "删除一条任务。",
    request: z.object({ id: z.number().int(), dateKey }),
    response: stateResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.tasks).where(eq(schema.tasks.id, args.id));
      ctx.invalidateQueries();
      return buildState(ctx, args.dateKey);
    },
  }),

  toggleComplete: defineAction({
    description: "完成或撤销今日任务，同步点数、好感与经验。",
    request: z.object({ id: z.number().int(), dateKey }),
    response: z.object({
      state: stateResponse,
      action: z.enum(["completed", "undone"]),
      gained: z.object({ points: z.number(), affection: z.number(), exp: z.number() }),
      leveledUp: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const p = await ensureProfile(ctx);
      const [task] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, args.id));
      if (!task) throw new Error("任务不存在");
      const r = REWARDS[task.difficulty] ?? REWARDS[1]!;
      const [existing] = await db.select().from(schema.completions)
        .where(and(eq(schema.completions.taskId, args.id), eq(schema.completions.dateKey, args.dateKey)));
      const oldLevel = Math.floor(p.exp / 100) + 1;
      let action: "completed" | "undone";
      if (existing) {
        await db.delete(schema.completions).where(eq(schema.completions.id, existing.id));
        await db.update(schema.profile).set({
          points: Math.max(0, p.points - r.points),
          affection: Math.max(0, p.affection - r.affection),
          exp: Math.max(0, p.exp - r.exp),
        }).where(eq(schema.profile.id, 1));
        if (task.daily === 0) await db.update(schema.tasks).set({ archived: 0 }).where(eq(schema.tasks.id, task.id));
        action = "undone";
      } else {
        await db.insert(schema.completions).values({ taskId: task.id, dateKey: args.dateKey, title: task.title, points: r.points });
        await db.update(schema.profile).set({
          points: p.points + r.points, affection: p.affection + r.affection, exp: p.exp + r.exp,
        }).where(eq(schema.profile.id, 1));
        if (task.daily === 0) await db.update(schema.tasks).set({ archived: 1 }).where(eq(schema.tasks.id, task.id));
        action = "completed";
      }
      ctx.invalidateQueries();
      const state = await buildState(ctx, args.dateKey);
      return { state, action, gained: r, leveledUp: action === "completed" && state.profile.level > oldLevel };
    },
  }),

  upgradeEquip: defineAction({
    description: "消耗点数升级一件装备。",
    request: z.object({ key: z.string().min(1).max(20), dateKey }),
    response: z.object({ state: stateResponse, ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const p = await ensureProfile(ctx);
      const item = EQUIP_CATALOG.find((e) => e.key === args.key);
      if (!item) throw new Error("装备不存在");
      const [row] = await db.select().from(schema.equipment).where(eq(schema.equipment.equipKey, args.key));
      const level = row?.level ?? 0;
      if (level >= 5) return { state: await buildState(ctx, args.dateKey), ok: false, message: "已满级" };
      const cost = item.base * (level + 1);
      if (p.points < cost) return { state: await buildState(ctx, args.dateKey), ok: false, message: `点数不足，还差 ${cost - p.points} 点` };
      await db.update(schema.profile).set({ points: p.points - cost }).where(eq(schema.profile.id, 1));
      if (row) await db.update(schema.equipment).set({ level: level + 1 }).where(eq(schema.equipment.equipKey, args.key));
      else await db.insert(schema.equipment).values({ equipKey: args.key, level: 1 });
      ctx.invalidateQueries();
      return { state: await buildState(ctx, args.dateKey), ok: true, message: `${item.name} 升级到 Lv.${level + 1}` };
    },
  }),

  loadExamples: defineAction({
    description: "载入示例任务（已存在时不重复）。",
    request: z.object({ dateKey }),
    response: stateResponse,
    async handler(ctx, args) {
      await insertExamples(ctx);
      ctx.invalidateQueries();
      return buildState(ctx, args.dateKey);
    },
  }),

  clearExamples: defineAction({
    description: "清空全部示例任务。",
    request: z.object({ dateKey }),
    response: stateResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.tasks).where(eq(schema.tasks.isExample, 1));
      ctx.invalidateQueries();
      return buildState(ctx, args.dateKey);
    },
  }),

  resetAll: defineAction({
    description: "清空全部数据回到首次设置。",
    request: z.object({ dateKey }),
    response: stateResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.tasks);
      await db.delete(schema.completions);
      await db.delete(schema.equipment);
      await db.delete(schema.profile);
      ctx.invalidateQueries();
      return buildState(ctx, args.dateKey);
    },
  }),
} satisfies ActionsModule;
