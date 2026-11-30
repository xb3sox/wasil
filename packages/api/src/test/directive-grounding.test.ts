/**
 * Issues #200 and #201: the acknowledgement for directive-only replies and
 * the appointment grounding rule (`appointmentFromVisitor`). Pure functions;
 * the stream/storage/outbox path is covered in leads-appointments.test.ts.
 */
import { describe, expect, it } from "vitest";

import {
  appointmentFromVisitor,
  createBlankReplyResolver,
} from "../modules/chat/directive-actions";
import {
  DIRECTIVE_EXAMPLES,
  isBlankReply,
  isPromptExampleValue,
  parseDirectives,
  zoneOffsetLabel,
} from "../modules/chat/directives";
import { createDirectiveStreamTransform } from "../modules/chat/model-gateway";
import { buildDirectiveInstructions } from "../modules/chat/prompt-builder";

const TZ = "Asia/Riyadh";
const NOW = new Date("2026-12-01T09:00:00Z");

const textPart = (id: string, ...texts: string[]) => [
  { type: "text-start", id },
  ...texts.map((text) => ({ type: "text-delta", id, text })),
  { type: "text-end", id },
];
const end = [{ type: "finish-step" }, { type: "finish" }];

function ground(
  directive: string,
  visitorText: string,
  knowledgeText = "",
  latestVisitorMessage = visitorText.split("\n").at(-1)!,
) {
  const appt = parseDirectives(directive, { timeZone: TZ }).appointment!;
  return appointmentFromVisitor(appt, {
    visitorText,
    latestVisitorMessage,
    knowledgeText,
    now: NOW,
    timeZone: TZ,
  });
}

describe("Issue #201: appointment grounding", () => {
  it("the exact journey case: copied Arabic example values never reach staff", () => {
    const visitor =
      "I would like to book a cleaning appointment tomorrow at 5pm.";
    expect(ground("[[APPT]] تنظيف أسنان | | بكرة العصر |", visitor)).toEqual({
      service: undefined,
      requestedAt: null,
      requestedTimeText: visitor,
      notes: undefined,
    });
  });

  it("keeps the visitor's own words for the time (English and Arabic, any digits)", () => {
    expect(
      ground(
        "[[APPT]] cleaning | 2026-12-02T17:00:00+03:00 | Tomorrow at 5PM",
        "book a cleaning tomorrow at 5pm please",
      ),
    ).toMatchObject({
      service: "cleaning",
      requestedTimeText: "Tomorrow at 5PM",
      requestedAt: new Date("2026-12-02T14:00:00Z"),
    });
    expect(
      ground(
        "[[APPT]] تنظيف | 2026-12-02T17:00:00+03:00 | بكرة الساعة 5 العصر",
        "ابي احجز تنظيف بكرة الساعة ٥ العصر",
      ),
    ).toMatchObject({
      service: "تنظيف",
      requestedTimeText: "بكرة الساعة 5 العصر",
    });
  });

  it("a reworded time gives way to the visitor's latest message (trimmed)", () => {
    expect(
      ground(
        "[[APPT]] Cleaning | | Tuesday afternoon",
        "book a cleaning\n  next Tuesday after work  ",
        "",
        "  next Tuesday after work  ",
      ).requestedTimeText,
    ).toBe("next Tuesday after work");
  });

  it("keeps a service the visitor or the knowledge named (Arabic article folded), drops others", () => {
    const kb = "سعر تنظيف الأسنان: 300 ريال. We offer teeth whitening.";
    expect(
      ground("[[APPT]] تنظيف أسنان | | بكرة", "ابي موعد بكرة", kb).service,
    ).toBe("تنظيف أسنان");
    expect(
      ground("[[APPT]] Teeth whitening | | tomorrow", "tomorrow", kb).service,
    ).toBe("Teeth whitening");
    expect(
      ground("[[APPT]] Implants | | tomorrow", "tomorrow", kb).service,
    ).toBeUndefined();
  });

  it("never stitches a service together from different sources", () => {
    expect(
      ground(
        "[[APPT]] Teeth whitening | | tomorrow",
        "teeth tomorrow",
        "whitening",
      ).service,
    ).toBeUndefined();
    expect(
      ground("[[APPT]] whitening teeth | | x", "x", "teeth whitening").service,
    ).toBeUndefined();
  });

  it("rejects every prompt example value and any <placeholder>", () => {
    const visitor = "book cleaning tomorrow 5pm";
    for (const set of Object.values(DIRECTIVE_EXAMPLES)) {
      const result = ground(
        `[[APPT]] ${set.service} | | ${set.timeText} | ${set.notes}`,
        `${visitor} ${set.service} ${set.timeText}`,
        set.service,
        visitor,
      );
      expect(result).toMatchObject({
        service: undefined,
        requestedTimeText: visitor,
        notes: undefined,
      });
    }
    expect(isPromptExampleValue("<anything>")).toBe(true);
    expect(isPromptExampleValue("Cleaning")).toBe(false);
  });

  it("keeps an ISO time only when it is in the future and within 12 months", () => {
    // No relative day or clock time in the visitor's words: only the window applies.
    const visitor = "a cleaning visit please, whenever suits";
    const at = (iso: string) =>
      ground(`[[APPT]] cleaning | ${iso} | whenever suits`, visitor)
        .requestedAt;
    expect(at("2026-12-02T16:00:00+03:00")).toEqual(
      new Date("2026-12-02T13:00:00Z"),
    );
    expect(at("2026-11-30T16:00:00+03:00")).toBeNull(); // past
    expect(at("2027-11-30T16:00:00+03:00")).toEqual(
      new Date("2027-11-30T13:00:00Z"),
    );
    expect(at("2028-01-05T16:00:00+03:00")).toBeNull(); // > 12 months
    expect(at("2027-12-01T09:00:00Z")).toEqual(new Date("2027-12-01T09:00Z"));
    expect(at("2027-12-01T09:01:00Z")).toBeNull();
    expect(at("YYYY-MM-DDTHH:mm:00+03:00")).toBeNull();

    // 29 February clamps to the 28th a year later.
    const leapNow = new Date("2028-02-29T09:00:00Z");
    const leap = (iso: string) =>
      appointmentFromVisitor(
        parseDirectives(`[[APPT]] x | ${iso} | y`, { timeZone: TZ })
          .appointment!,
        {
          visitorText: "x",
          latestVisitorMessage: "x",
          knowledgeText: "",
          now: leapNow,
          timeZone: TZ,
        },
      ).requestedAt;
    expect(leap("2029-02-28T09:00:00Z")).not.toBeNull();
    expect(leap("2029-02-28T09:01:00Z")).toBeNull();
  });

  it("drops an ISO time that contradicts the visitor's day or clock time (the live qwen3 case)", () => {
    const visitor =
      "I would like to book a cleaning appointment tomorrow at 5pm.";
    // Live model output: today at 17:00 for "tomorrow at 5pm", text "5pm".
    expect(
      ground("[[APPT]] cleaning | 2026-12-01T17:00:00+03:00 | 5pm", visitor),
    ).toMatchObject({
      service: "cleaning",
      requestedAt: null,
      requestedTimeText: visitor,
    });
    const iso = (value: string, text = visitor) =>
      ground(`[[APPT]] cleaning | ${value} | 5pm`, text).requestedAt;
    expect(iso("2026-12-02T16:00:00+03:00")).toBeNull(); // 4pm, not 5pm
    expect(iso("2026-12-02T17:00:00+03:00")).toEqual(
      new Date("2026-12-02T14:00:00Z"),
    );
    expect(iso("2026-12-02T09:30:00+03:00", "tomorrow 9:30 am")).toEqual(
      new Date("2026-12-02T06:30:00Z"),
    );
    // Arabic relative days.
    expect(iso("2026-12-01T17:00:00+03:00", "ابي موعد بكرة العصر")).toBeNull();
    expect(
      iso("2026-12-02T17:00:00+03:00", "ابي موعد بكرة العصر"),
    ).not.toBeNull();
    expect(
      iso("2026-12-03T17:00:00+03:00", "ابي موعد بعد بكرة العصر"),
    ).not.toBeNull();
    expect(iso("2026-12-01T18:00:00+03:00", "اليوم الساعة ٦")).not.toBeNull();
    // 24-hour clock times count; one alone is checked.
    expect(
      iso("2026-12-01T17:30:00+03:00", "Can I come today at 17:30?"),
    ).not.toBeNull();
    expect(
      iso("2026-12-01T17:00:00+03:00", "Can I come today at 17:30?"),
    ).toBeNull();
    expect(iso("2026-12-02T17:30:00+03:00", "tomorrow at 5:30")).not.toBeNull();
    expect(
      iso("2026-12-02T00:30:00+03:00", "tomorrow at 00:30"),
    ).not.toBeNull();
    expect(iso("2026-12-02T12:30:00+03:00", "tomorrow at 00:30")).toBeNull();
    // Arabic am/pm markers.
    expect(
      iso("2026-12-02T17:30:00+03:00", "بكرة الساعة ٥:٣٠ م"),
    ).not.toBeNull();
    expect(iso("2026-12-02T05:30:00+03:00", "بكرة الساعة ٥:٣٠ م")).toBeNull();
    expect(iso("2026-12-02T09:00:00+03:00", "بكرة ٩ صباحا")).not.toBeNull();
    expect(iso("2026-12-02T21:00:00+03:00", "بكرة ٩ صباحا")).toBeNull();
    // Fail-safe: expressions that cannot all agree never confirm a time.
    expect(
      iso(
        "2026-12-01T17:30:00+03:00",
        "5pm won't work. Can I come today at 17:30?",
      ),
    ).toBeNull();
    expect(
      iso(
        "2026-12-01T17:00:00+03:00",
        "Tomorrow won't work. Can I come today at 5pm?",
      ),
    ).toBeNull();
  });

  it("keeps an ISO time only when the visitor's words positively confirm it (unknown never means accept)", () => {
    const iso = (value: string, text: string) =>
      ground(`[[APPT]] cleaning | ${value} | x`, text);
    // Tashkeel and Eastern-Arabic digits are normalised first.
    expect(
      iso("2026-12-02T17:30:00+03:00", "بكرة ٥:٣٠ صباحًا").requestedAt,
    ).toBeNull();
    expect(
      iso("2026-12-02T05:30:00+03:00", "بكرة ٥:٣٠ صباحًا").requestedAt,
    ).toEqual(new Date("2026-12-02T02:30:00Z"));
    expect(
      iso("2026-12-02T17:30:00+03:00", "بكرة ۵:۳۰ مساءً").requestedAt,
    ).not.toBeNull();
    expect(
      iso("2026-12-02T17:30:00+03:00", "tomorrow 5:30 م").requestedAt,
    ).not.toBeNull();
    // Period words.
    expect(
      iso("2026-12-02T10:00:00+03:00", "بكرة العصر").requestedAt,
    ).toBeNull();
    expect(
      iso("2026-12-02T16:00:00+03:00", "بكرة العصر").requestedAt,
    ).not.toBeNull();
    expect(
      iso("2026-12-02T09:00:00+03:00", "tomorrow morning").requestedAt,
    ).not.toBeNull();
    expect(
      iso("2026-12-02T20:00:00+03:00", "tomorrow morning").requestedAt,
    ).toBeNull();
    // Expressions the parser does not model: dropped, visitor's words kept.
    for (const text of [
      "tomorrow after maghrib",
      "بكرة بعد صلاة العشاء",
      "next Tuesday at 4pm",
      "in two hours",
      "tomorrow 17pm",
    ]) {
      const result = iso("2026-12-02T19:00:00+03:00", text);
      expect({ text, at: result.requestedAt }).toEqual({ text, at: null });
      expect(result.requestedTimeText).toBe(text);
    }
    // Ordinary words are not mistaken for times.
    expect(
      iso("2026-12-02T16:00:00+03:00", "May I come tomorrow at 4pm? I am free")
        .requestedAt,
    ).not.toBeNull();
  });

  it("never stitches the time text across separate visitor messages", () => {
    expect(
      ground(
        "[[APPT]] cleaning | | tomorrow at 5pm",
        "book a cleaning for tomorrow\nat 5pm",
      ).requestedTimeText,
    ).toBe("at 5pm");
  });

  it("never stitches a service across lines (adjacent sources)", () => {
    expect(
      ground(
        "[[APPT]] dental cleaning | | x",
        "x",
        "We offer dental\ncleaning tools are sold separately",
      ).service,
    ).toBeUndefined();
  });

  it("the prompt shows placeholders only, with the zone's real offset", () => {
    const prompt = buildDirectiveInstructions({ timeZone: TZ, now: NOW });
    expect(prompt).not.toContain("بكرة العصر");
    expect(prompt).not.toContain("تنظيف أسنان");
    expect(prompt).not.toContain("0501234567");
    expect(prompt).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    expect(prompt).toContain(DIRECTIVE_EXAMPLES.en.service);
    expect(prompt).toContain(DIRECTIVE_EXAMPLES.ar.timeText);
    expect(prompt).toContain("YYYY-MM-DDTHH:mm:00±HH:MM");
    expect(prompt).toContain("today it is +03:00");
    expect(prompt).toContain("never copy example values");
    expect(prompt).toMatch(/action line is never the whole reply/);
    expect(zoneOffsetLabel(NOW, "America/St_Johns")).toBe("-03:30");
  });
});

describe("Issue #200: acknowledgement for directive-only replies", () => {
  const acks = {
    lead: "LEAD-ACK",
    appointment: "APPT-ACK",
    escalate: "ESC-ACK",
    generic: "GENERIC-ACK",
  };
  const resolve = createBlankReplyResolver({
    acknowledgements: acks,
    visitorText: "I'm Sara, 0551112222, cleaning tomorrow",
    channel: "widget",
  });

  it("picks the acknowledgement by directive", () => {
    expect(resolve("[[LEAD]] Sara | 0551112222")).toBe("LEAD-ACK");
    expect(resolve("[[APPT]] cleaning | | tomorrow")).toBe("APPT-ACK");
    expect(resolve("[[ESCALATE]]")).toBe("ESC-ACK");
    expect(
      resolve("[[LEAD]] Sara | 0551112222\n[[APPT]] cleaning | | tomorrow"),
    ).toBe("LEAD-ACK APPT-ACK");
    // A handoff takes priority over everything else.
    expect(resolve("[[LEAD]] Sara\n[[ESCALATE]]")).toBe("ESC-ACK");
  });

  it.each([
    ["empty", "", true],
    ["spaces", "  \n\t ", true],
    ["zero-width only", "​‏⁠", true],
    ["lone variation selector", "️", true],
    ["punctuation only", " ...!؟،", true],
    ["mark after punctuation", ".́", true],
    ["keycap #", "#️⃣", false],
    ["keycap * without selector", "*⃣", false],
    ["thumbs up", "👍", false],
    ["Arabic letter", "ب", false],
    ["Arabic letter with tashkeel", "بً", false],
    ["digit", "5", false],
    ["ok", "ok", false],
  ])("isBlankReply: %s", (_name, text, blank) => {
    expect(isBlankReply(text)).toBe(blank);
  });

  it("blank, punctuation-only or invisible visible text counts as empty; emoji do not", () => {
    expect(resolve("#️⃣\n[[LEAD]] Sara")).toBeNull();
    expect(resolve(" .\n[[LEAD]] Sara")).toBe("LEAD-ACK");
    expect(resolve("​‏\n[[LEAD]] Sara")).toBe("LEAD-ACK");
    expect(resolve("️\n[[LEAD]] Sara")).toBe("LEAD-ACK");
    expect(resolve("👍\n[[LEAD]] Sara")).toBeNull();
    expect(isBlankReply(" ...\n!")).toBe(true);
    expect(isBlankReply("ok")).toBe(false);
    expect(isBlankReply("تم")).toBe(false);
  });

  it("generic when nothing the directive carried is usable", () => {
    expect(resolve("[[LEAD]] Mallory | 0599999999")).toBe("GENERIC-ACK");
    expect(resolve("[[lead]] Sara")).toBe("GENERIC-ACK"); // malformed
  });

  it("leaves readable replies and empty model output alone", () => {
    expect(resolve("Thanks Sara!\n[[LEAD]] Sara")).toBeNull();
    expect(resolve("")).toBeNull();
    expect(resolve("   ")).toBeNull();
  });

  /** Runs model parts through the directive stream transform. */
  async function streamThrough(parts: Array<Record<string, unknown>>) {
    let raw = "";
    let visible = "";
    const transform = createDirectiveStreamTransform(
      (text) => {
        raw = text;
      },
      {
        resolveBlankReply: resolve,
        onVisibleText: (text) => {
          visible = text;
        },
      },
    )({
      tools: {},
      stopStream: () => {},
    } as never);
    const out = new ReadableStream({
      start(controller) {
        for (const part of parts) controller.enqueue(part);
        controller.close();
      },
    }).pipeThrough(transform as never);
    const seen: Array<{ type: string; text?: string; id?: string }> = [];
    for await (const part of out as AsyncIterable<(typeof seen)[number]>) {
      seen.push(part);
    }
    return {
      seen,
      text: seen
        .filter((p) => p.type === "text-delta")
        .map((p) => p.text)
        .join(""),
      // What executeGroundedChatTurn stores, and what it acts on.
      stored: visible.trim(),
      directives: parseDirectives(raw, { timeZone: TZ }),
    };
  }

  it("stream transform: the acknowledgement is its own text part before the step ends", async () => {
    const { seen, text, stored } = await streamThrough([
      ...textPart("a", " .\n[[LE", "AD]] Sara | 0551112222"),
      ...end,
    ]);
    expect(text).toBe("LEAD-ACK");
    expect(stored).toBe(text);
    // A stray variation selector is held back too, never streamed alone.
    const selector = await streamThrough([
      ...textPart("v", "️\n[[LEAD]] Sara"),
      ...end,
    ]);
    expect(selector.text).toBe("LEAD-ACK");
    const types = seen.map((p) => p.type);
    expect(types.slice(-5)).toEqual([
      "text-start",
      "text-delta",
      "text-end",
      "finish-step",
      "finish",
    ]);
  });

  it("stream transform: decided per generation, so a later readable part wins", async () => {
    const run = await streamThrough([
      ...textPart("a", "[[LEAD]] Sara | 0551112222"),
      ...textPart("b", "Thanks Sara!"),
      ...end,
    ]);
    expect(run.text).toBe("Thanks Sara!");
    expect(run.stored).toBe(run.text);
    // The directive ends with its part: the phone is not glued to part b.
    expect(run.directives.lead).toEqual({ name: "Sara", phone: "0551112222" });

    // Two readable parts: stored exactly as streamed (no inserted newline).
    const plain = await streamThrough([
      ...textPart("a", "Thank"),
      ...textPart("b", " you"),
      ...end,
    ]);
    expect(plain.text).toBe("Thank you");
    expect(plain.stored).toBe("Thank you");
    // A literal bracket held at a part boundary: stored as streamed.
    const bracket = await streamThrough([
      ...textPart("a", "See ["),
      ...textPart("b", "details]"),
      ...end,
    ]);
    expect(bracket.text).toBe("See [details]");
    expect(bracket.stored).toBe("See [details]");

    const blank = await streamThrough([
      ...textPart("a", "[[LEAD]] Sara"),
      ...textPart("b", " ."),
      ...end,
    ]);
    expect(blank.text).toBe("LEAD-ACK");
    expect(blank.stored).toBe(blank.text);
  });

  it("stream transform: an aborted stream (no finish) gets no acknowledgement", async () => {
    const { text } = await streamThrough([
      { type: "text-start", id: "a" },
      { type: "text-delta", id: "a", text: "[[ESCALATE]]" },
    ]);
    expect(text).toBe("");
  });
});
