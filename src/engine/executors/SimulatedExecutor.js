// ─────────────────────────────────────────────────────────────
// SimulatedExecutor — canned but plausible outputs, paced by the sim clock.
// No network, no model. Everything it returns is fictional.
// ─────────────────────────────────────────────────────────────
import { Executor } from './Executor.js';
import { content } from './simulatedContent.js';

export class SimulatedExecutor extends Executor {
  get simulated() { return true; }

  async execute(input) {
    const { stage, actors, primary, ctx } = input;
    const build = content[stage.id];
    const res = build
      ? build(input)
      : { lines: [], summary: `${stage.name}: اكتملت (محتوى عام)`, output: `اكتملت مرحلة «${stage.name}».` };

    // Resolve speaker shortcuts and play the lines evenly across the stage.
    const resolve = (who) => (who === 'primary' ? primary.id : who === 'chief' ? 'chief' : who);
    const lines = res.lines.length ? res.lines : [{ who: actors[0]?.id, text: res.summary }];
    const slice = Math.max(stage.duration / lines.length, 600);
    for (const l of lines) {
      ctx.say(resolve(l.who), l.text);
      await ctx.wait(slice);
    }
    return { summary: res.summary, output: res.output, requests: res.requests || [], source: 'simulated' };
  }

  /** Canned agent-to-agent answer. Conflicts are never "resolved" by a simulation — they go to the supervisor. */
  async answer({ req, ctx }) {
    if (ctx?.wait) await ctx.wait(1200);
    const conflict = req.kind === 'conflict';
    return {
      answer: conflict ? 'التعارض يحتاج قراراً تنسيقياً بين التخصصين؛ أُحيله إلى المشرف الفني. (رد محاكى)' : 'تم التحقق من النقطة المذكورة ولا مانع منها من جهتي. (رد محاكى — لم يُستدعَ نموذج حقيقي)',
      resolved: !conflict, followUp: '', source: 'simulated',
    };
  }

  async reply({ agent, message, task }) {
    const status = task
      ? `أعمل حالياً على المهمة ${task.id}.`
      : 'لا توجد مهمة نشطة لدي الآن.';
    const body = /حالة|وضع|status/i.test(message)
      ? status
      : `استلمت رسالتك: «${message.length > 60 ? message.slice(0, 60) + '…' : message}». ${status}`;
    return `${body} (رد تجريبي من ${agent.name} — لم يُستدعَ نموذج حقيقي)`;
  }
}
