/**
 * Demo project — "الحصة الأخيرة", a short film made by a school media club in
 * Kuwait. Loaded on demand from the Projects screen so a new user sees what a
 * finished breakdown actually looks like.
 *
 * The scenes are produced by running the real parser over a real script, so the
 * demo also demonstrates that the analysis pipeline works end to end; the
 * character sheets and a few frame details are then authored on top.
 */

import { parseScript } from "@/lib/parser/script-parser";
import { buildFromParse, emptyProject } from "@/lib/model";
import type { Project } from "@/types/domain";

export const DEMO_SCRIPT = `مشهد ١ — خارجي. بوابة مدرسة ثانوية في الكويت — صباحًا

شمس صباح حارة على بوابة حديدية زرقاء. حافلة مدرسية تفرغ حمولتها من الطالبات.
أسماء تقف جانبًا، تحمل حقيبة ظهر وكاميرا صغيرة، تراجع قائمة اللقطات في دفتر.
نورة تركض نحوها لاهثة.

نورة: (تلهث) آسفة! الزحمة عند الدائري الرابع كانت قاتلة.

أسماء: الجرس بعد سبع دقايق ونحن ما صوّرنا ولا لقطة.

نورة: نصوّر بالفسحة، لا تقلقين.

أسماء: بالفسحة الساحة مزدحمة. نبي الصوت نظيف.

مشهد ٢ — داخلي. ممر المدرسة — صباحًا

ممر طويل بأرضية لامعة وخزائن معدنية. ضوء يدخل من نوافذ علوية.
الطالبات يتدفقن نحو الفصول. أسماء ونورة تمشيان بسرعة وسط الزحام.
أسماء ترفع الكاميرا وتصوّر الممر وهي تمشي.

نورة: الأستاذة هدى قالت لازم نخلص المونتاج قبل الخميس.

أسماء: أدري. باقي عندنا مشهد واحد بس.

مشهد ٣ — داخلي. الفصل الدراسي — نهارًا

فصل هادئ. سبورة بيضاء مكتوب عليها عنوان الدرس. طاولات مرتبة، ونافذة كبيرة تطل على الساحة.
الأستاذة هدى تقف قرب السبورة وتراجع أوراقًا. تدخل أسماء ونورة متأخرتين.

الأستاذة هدى: تأخرتوا خمس دقايق.

أسماء: كنا نجهز مشروع النادي الإعلامي يا أستاذة.

الأستاذة هدى: (تبتسم) طيب. أبي أشوف الفيلم قبل أي أحد.

نورة: وعد.

مشهد ٤ — خارجي. ساحة المدرسة — عصرًا

الساحة فاضية بعد انتهاء الدوام. ظلال طويلة على الأرض الإسمنتية. علم الكويت يرفرف ببطء.
أسماء تضبط الكاميرا على حامل ثلاثي. نورة تقف أمام العدسة وتراجع نصها.

أسماء: جاهزة؟ تصوير.

نورة: هذي مدرستنا. ست سنوات ونحن نمشي في نفس الممر، ونظن إنه طويل. اليوم اكتشفنا إنه قصير.

أسماء: قطع. ممتازة.

مشهد ٥ — داخلي. غرفة النادي الإعلامي — مساءً

غرفة صغيرة فيها جهاز كمبيوتر وشاشة كبيرة وملصقات أفلام على الجدران. إضاءة خافتة من مصباح مكتب.
أسماء ونورة تجلسان أمام الشاشة. الأستاذة هدى تقف خلفهما.
على الشاشة تمر لقطات الفيلم واحدة تلو الأخرى.

الأستاذة هدى: من علّمكم هذي اللقطة؟

نورة: يوتيوب.

الأستاذة هدى: (تضحك) طيب، اليوتيوب علّمكم زين.

مشهد ٦ — خارجي. بوابة المدرسة — غروبًا

نفس البوابة الزرقاء، لكن الضوء الآن ذهبي منخفض. الحارس يغلق البوابة ببطء.
أسماء ونورة تخرجان معًا، والكاميرا في يد نورة هذه المرة.
تتوقف أسماء، تلتفت للمدرسة نظرة أخيرة، ثم تمشي.
`;

export function buildDemoProject(): Project {
  const project = emptyProject("الحصة الأخيرة — فيلم قصير", "film");
  project.settings.aspectRatio = "16:9";
  project.settings.visualStyle =
    "واقعي سينمائي، ألوان دافئة خفيفة، تباين متوسط، حبيبات فيلم ناعمة";
  project.scriptText = DEMO_SCRIPT;

  const parsed = parseScript(DEMO_SCRIPT);
  const { scenes, characters } = buildFromParse(parsed, { generateFrames: true });

  project.scenes = scenes;
  project.characters = characters;

  // --- character reference sheets -------------------------------------
  const sheet = (
    name: string,
    values: Partial<(typeof project.characters)[number]>,
  ) => {
    const character = project.characters.find((c) => c.name === name);
    if (character) Object.assign(character, values);
  };

  sheet("أسماء", {
    role: "الشخصية الرئيسية — طالبة ومخرجة نادي الإعلام",
    age: "16 سنة",
    faceFeatures: "وجه بيضاوي، حاجبان كثيفان، عينان بنيتان واسعتان، ابتسامة خفيفة متحفظة",
    skinTone: "بشرة قمحية فاتحة",
    hair: "شعر أسود كثيف مربوط ذيل حصان، خصلات أمامية متناثرة",
    build: "قوام نحيل، طول متوسط 163 سم، وقفة مستقيمة",
    wardrobe: "زي مدرسي كويتي: تنورة كحلية طويلة وقميص أبيض، وسترة كحلية خفيفة",
    accessories: "حقيبة ظهر رمادية، كاميرا صغيرة معلقة على الرقبة، ساعة رقمية سوداء",
    visualStyle: "تصوير واقعي، إضاءة طبيعية، بدون تجميل مبالغ فيه",
    consistencyNotes:
      "أسماء دائمًا بشعر مربوط وكاميرا على رقبتها. لا تغيّر لون عينيها ولا كثافة حاجبيها بين اللقطات.",
  });

  sheet("نورة", {
    role: "صديقة أسماء — مقدمة الفيلم",
    age: "16 سنة",
    faceFeatures: "وجه مستدير، خدود ممتلئة، عينان عسليتان، تعابير حيوية",
    skinTone: "بشرة قمحية",
    hair: "شعر بني داكن مموج قصير حتى الكتف",
    build: "قوام ممتلئ قليلًا، طول 158 سم",
    wardrobe: "نفس الزي المدرسي مع سترة رمادية بدل الكحلية",
    accessories: "نظارة طبية بإطار رفيع ذهبي، حقيبة كتف قماشية",
    visualStyle: "تصوير واقعي، إضاءة طبيعية",
    consistencyNotes:
      "النظارة الذهبية الرفيعة ثابتة في كل اللقطات ولا تُحذف أبدًا. الشعر دائمًا مكشوف حتى الكتف.",
  });

  sheet("الأستاذة هدى", {
    role: "معلمة ومشرفة النادي الإعلامي",
    age: "أربعينية",
    faceFeatures: "ملامح هادئة، عينان داكنتان، تجاعيد ابتسامة خفيفة حول العينين",
    skinTone: "بشرة قمحية داكنة",
    hair: "حجاب أسود بسيط يغطي الشعر بالكامل",
    build: "قوام متوسط، طول 165 سم، حركة هادئة واثقة",
    wardrobe: "عباءة سوداء أنيقة فوق قميص كحلي، حذاء مسطح",
    accessories: "بطاقة تعريف معلقة، أوراق مطبوعة في اليد",
    visualStyle: "تصوير واقعي، إضاءة ناعمة",
    consistencyNotes:
      "الحجاب الأسود ثابت في كل المشاهد. لا تُظهر الشعر إطلاقًا.",
  });

  // --- a few authored frame details, so the board opens with real content ---
  const scene1 = project.scenes[0];
  if (scene1?.frames[0]) {
    Object.assign(scene1.frames[0], {
      title: "تأسيس بوابة المدرسة",
      description:
        "لقطة واسعة للبوابة الحديدية الزرقاء وشمس الصباح خلفها، الحافلة تفرغ الطالبات على اليمين.",
      shotType: "لقطة تأسيسية",
      cameraMove: "بان أفقي",
      lens: "عدسة 24mm واسعة",
      lighting: "ضوء شمس مباشر",
      mood: "متفائل",
      soundEffects: "محرك حافلة، أصوات طالبات، بوابة حديدية",
      duration: 6,
      status: "ready" as const,
      notes: "يُصوَّر قبل 7:15 ص قبل أن ترتفع الشمس ويقسو الظل.",
    });
  }
  if (scene1?.frames[1]) {
    Object.assign(scene1.frames[1], {
      characterAction: "نورة تركض داخل الكادر لاهثة وتتوقف بجانب أسماء.",
      soundEffects: "خطوات سريعة، لهاث",
      status: "in_progress" as const,
    });
  }

  const scene4 = project.scenes[3];
  if (scene4?.frames[0]) {
    Object.assign(scene4.frames[0], {
      title: "الساحة الفارغة",
      description: "ساحة فارغة بظلال طويلة، علم الكويت يرفرف ببطء في عمق الكادر.",
      shotType: "لقطة واسعة",
      cameraMove: "ثابتة",
      lighting: "ساعة ذهبية",
      mood: "حالم",
      music: "بيانو هادئ منفرد",
      duration: 7,
      status: "ready" as const,
    });
  }

  const scene6 = project.scenes[5];
  if (scene6?.frames[0]) {
    Object.assign(scene6.frames[0], {
      title: "البوابة عند الغروب",
      description: "نفس بوابة المشهد الأول، لكن بضوء ذهبي منخفض والحارس يغلقها ببطء.",
      shotType: "لقطة تأسيسية",
      cameraMove: "دوللي إن",
      lens: "عدسة 35mm طبيعية",
      lighting: "ساعة ذهبية",
      mood: "مهيب",
      voiceover: "ست سنوات، وما انتبهنا إن الممر كان قصير.",
      music: "بيانو هادئ يتلاشى",
      duration: 8,
      notes: "تُطابق زاوية اللقطة الأولى في المشهد ١ تمامًا — الفكرة قفلة بصرية.",
      status: "ready" as const,
    });
  }

  // Link every frame to the characters its scene actually contains.
  for (const scene of project.scenes) {
    for (const frame of scene.frames) {
      if (!frame.characterIds.length) frame.characterIds = [...scene.characterIds];
    }
  }

  project.sceneCount = project.scenes.length;
  project.frameCount = project.scenes.reduce((n, s) => n + s.frames.length, 0);
  return project;
}
