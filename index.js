const BOT_TOKEN = "8838593348:AAHXBH62IHUJUuqRW-_yQFhenZRHK9XrtRM";
const ADMIN_IDS = [7637201721, 6173250212];
const ROUTER_BOT_USERNAME = "Li_sa_si_bot"; // یوزرنیم ربات واسط شما

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ==========================================
// کیبوردهای مدیریت
// ==========================================
const ADMIN_MAIN_KEYBOARD = {
  keyboard: [
    [{ text: "🗂 مدیریت رسانه‌ها" }, { text: "🔒 مدیریت کانال‌ها" }],
    [{ text: "👥 مدیریت کاربران" }, { text: "🛡️ تنظیم مدیر" }],
    [{ text: "👑 تنظیم مالک" }, { text: "⚙️ تنظیمات ربات" }],
    [{ text: "📘 راهنما" }]
  ],
  resize_keyboard: true,
  persistent: true
};

// ==========================================
// توابع کمکی نقش‌ها و دسترسی‌ها
// ========================.==================
function formatChannelId(input) {
  let cid = input.trim();
  if (cid.startsWith("https://t.me/")) {
    cid = "@" + cid.replace("https://t.me/", "");
  } else if (!cid.startsWith("@") && !cid.startsWith("-100")) {
    cid = "@" + cid;
  }
  return cid;
}

async function getIdList(env, kvKey) {
  try {
    const raw = await env.VIDEOS.get(kvKey);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? [...new Set(parsed.map(Number).filter(Boolean))] : [];
  } catch (e) {
    return [];
  }
}

async function addIdToList(env, kvKey, targetId) {
  const numId = Number(targetId);
  if (!Number.isSafeInteger(numId) || numId <= 0) {
    return { ok: false, reason: "invalid_id" };
  }
  const list = await getIdList(env, kvKey);
  if (list.includes(numId)) {
    return { ok: true, already: true };
  }
  list.push(numId);
  await env.VIDEOS.put(kvKey, JSON.stringify(list));
  return { ok: true, already: false };
}

async function removeIdFromList(env, kvKey, targetId) {
  const numId = Number(targetId);
  const list = await getIdList(env, kvKey);
  const nextList = list.filter((id) => id !== numId);
  await env.VIDEOS.put(kvKey, JSON.stringify(nextList));
  return nextList;
}

// مالک اصلی (ثابت) یا مالک اضافه‌شده در KV
async function isOwnerUser(env, userId) {
  const numId = Number(userId);
  if (ADMIN_IDS.includes(numId)) return true;
  const owners = await getIdList(env, "dynamic_owners");
  return owners.includes(numId);
}

// هر نوع ادمین (مالک اصلی، مالک داینامیک، یا مدیر داینامیک)
async function isAdminUser(env, userId) {
  const numId = Number(userId);
  if (await isOwnerUser(env, numId)) return true;
  const admins = await getIdList(env, "dynamic_admins");
  return admins.includes(numId);
}

async function resolveUserInput(message) {
  // ۱. بررسی فوروارد پیام (Bot API جدید و قدیمی)
  if (message.forward_origin) {
    if (message.forward_origin.type === "user" && message.forward_origin.sender_user?.id) {
      return {
        ok: true,
        userId: message.forward_origin.sender_user.id,
        label: message.forward_origin.sender_user.username
          ? `@${message.forward_origin.sender_user.username}`
          : String(message.forward_origin.sender_user.id)
      };
    }
    if (message.forward_origin.type === "hidden_user") {
      return {
        ok: false,
        error: "❌ کاربر مبدا تنظیمات حریم خصوصی فوروارد را بسته است و آیدی او قابل تشخیص نیست. لطفاً <b>آیدی عددی</b> یا <b>یوزرنیم (@username)</b> کاربر را بفرستید."
      };
    }
    return {
      ok: false,
      error: "❌ پیام فورواردشده مربوط به یک کاربر مستقیم نیست. لطفاً پیام یک کاربر را فوروارد کنید یا <b>آیدی عددی</b> / <b>یوزرنیم</b> او را بفرستید."
    };
  }

  if (message.forward_from && message.forward_from.id) {
    return {
      ok: true,
      userId: message.forward_from.id,
      label: message.forward_from.username
        ? `@${message.forward_from.username}`
        : String(message.forward_from.id)
    };
  }

  const rawText = (message.text || "").trim();
  if (!rawText) {
    return {
      ok: false,
      error: "❌ ورودی نامعتبر است. یک پیام از کاربر فوروارد کنید یا <b>آیدی عددی</b> یا <b>یوزرنیم</b> بفرستید."
    };
  }

  // ۲. بررسی آیدی عددی
  if (/^\d+$/.test(rawText)) {
    const numId = Number(rawText);
    if (!Number.isSafeInteger(numId) || numId <= 0) {
      return { ok: false, error: "❌ آیدی عددی واردشده معتبر نیست." };
    }
    return { ok: true, userId: numId, label: String(numId) };
  }

  // ۳. بررسی یوزرنیم (@username یا username)
  const cleanUsername = rawText.startsWith("@") ? rawText.slice(1).trim() : rawText;
  if (/^[a-zA-Z0-9_]{5,32}$/.test(cleanUsername)) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getChat?chat_id=@${cleanUsername}`);
      const data = await res.json();
      if (data.ok && data.result && data.result.id) {
        return {
          ok: true,
          userId: data.result.id,
          label: `@${cleanUsername}`
        };
      }
      return {
        ok: false,
        error: `❌ کاربری با یوزرنیم <code>@${cleanUsername}</code> پیدا نشد یا ربات هنوز با او تعاملی نداشته است. در صورت امکان <b>آیدی عددی</b> را بفرستید.`
      };
    } catch (e) {
      return { ok: false, error: "❌ خطا در استعلام یوزرنیم از تلگرام. لطفاً دوباره تلاش کنید." };
    }
  }

  return {
    ok: false,
    error: "❌ فرمت واردشده صحیح نیست. یک پیام از کاربر فوروارد کنید یا <b>آیدی عددی</b> یا <b>یوزرنیم</b> بفرستید."
  };
}

function buildRolePanelPayload(roleType, fixedIds, dynamicIds) {
  const isOwnerPanel = roleType === "owner";
  const titleText = isOwnerPanel
    ? "👑 <b>مدیریت مالک‌ها</b>\nمالک‌ها تمام دسترسی‌ها (از جمله تنظیم مالک و مدیر) را دارند."
    : "🛡️ <b>مدیریت مدیران</b>\nمدیرها دسترسی مدیریت ربات را دارند اما نمی‌توانند مالک یا مدیر تنظیم کنند.";

  const lines = [];
  let rowIndex = 1;

  if (isOwnerPanel) {
    for (const id of fixedIds) {
      lines.push(`${rowIndex++}. <code>${id}</code> <i>(مالک ثابت)</i>`);
    }
  }

  for (const id of dynamicIds) {
    lines.push(`${rowIndex++}. <code>${id}</code>`);
  }

  const listBlock = lines.length > 0 ? lines.join("\n") : "<i>هیچ موردی ثبت نشده است.</i>";
  const addCallback = isOwnerPanel ? "add_owner_prompt" : "add_admin_prompt";
  const addLabel = isOwnerPanel ? "➕ افزودن مالک جدید" : "➕ افزودن مدیر جدید";
  const delPrefix = isOwnerPanel ? "del_owner_" : "del_admin_";

  const inline_keyboard = dynamicIds.map((id) => ([
    { text: `👤 ${id}`, callback_data: `noop_role_${id}` },
    { text: "🗑 حذف", callback_data: `${delPrefix}${id}` }
  ]));

  inline_keyboard.push([{ text: addLabel, callback_data: addCallback }]);

  return {
    text: `${titleText}\n\n📋 <b>لیست ثبت‌شده:</b>\n${listBlock}`,
    reply_markup: { inline_keyboard }
  };
}

async function checkMembership(userId, channels) {
  let notJoined = [];
  for (const ch of channels) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getChatMember?chat_id=${ch.id}&user_id=${userId}`);
      const data = await res.json();
      if (!data.ok) {
        notJoined.push(ch);
        continue;
      }
      const status = data.result.status;
      if (status === "left" || status === "kicked") {
        notJoined.push(ch);
      }
    } catch (e) {
      notJoined.push(ch);
    }
  }
  return notJoined;
}

async function sendText(chatId, text, replyMarkup = null) {
  const payload = { chat_id: chatId, text: text, parse_mode: "HTML" };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

// ارسال پیام با قابلیت فورس ریپلای جهت حذف دیتابیس مراحل
async function sendForceReply(chatId, text) {
  await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: text,
      parse_mode: "HTML",
      reply_markup: { force_reply: true, selective: true }
    })
  });
}

// ==========================================
// هسته اصلی ورکر
// ==========================================
export default {
  async fetch(request, env, ctx) {
    if (request.method !== "POST") return new Response("OK", { status: 200 });

    let chatId = null;
    try {
      const update = await request.json();

      // ----------------------------------------------------
      // ۱. پردازش کلیک روی دکمه‌های شیشه‌ای (Callback)
      // ----------------------------------------------------
      if (update.callback_query) {
        const cb = update.callback_query;
        const cbData = cb.data;
        const adminUserId = cb.from.id;
        chatId = cb.message.chat.id;
        const msgId = cb.message.message_id;

        if (await isAdminUser(env, adminUserId)) {
          if (cbData.startsWith("noop_role_")) {
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ callback_query_id: cb.id })
            });
            return new Response("OK");
          }

          if (cbData === "add_owner_prompt" || cbData === "add_admin_prompt" || cbData.startsWith("del_owner_") || cbData.startsWith("del_admin_")) {
            if (!(await isOwnerUser(env, adminUserId))) {
              await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ callback_query_id: cb.id, text: "⛔ فقط مالک‌ها به این بخش دسترسی دارند.", show_alert: true })
              });
              return new Response("OK");
            }
          }

          if (cbData === "add_owner_prompt") {
            await sendForceReply(
              chatId,
              "👑 لطفاً <b>آیدی عددی</b>، <b>یوزرنیم (@username)</b> یا <b>یک پیام فورواردشده</b> از کاربر موردنظر برای تنظیم به‌عنوان <b>مالک</b> بفرستید (روی همین پیام ریپلای کنید):"
            );
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ callback_query_id: cb.id }) });
            return new Response("OK");
          }

          if (cbData === "add_admin_prompt") {
            await sendForceReply(
              chatId,
              "🛡️ لطفاً <b>آیدی عددی</b>، <b>یوزرنیم (@username)</b> یا <b>یک پیام فورواردشده</b> از کاربر موردنظر برای تنظیم به‌عنوان <b>مدیر</b> بفرستید (روی همین پیام ریپلای کنید):"
            );
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ callback_query_id: cb.id }) });
            return new Response("OK");
          }

          if (cbData.startsWith("del_owner_")) {
            const targetId = Number(cbData.replace("del_owner_", ""));
            const nextOwners = await removeIdFromList(env, "dynamic_owners", targetId);
            const payload = buildRolePanelPayload("owner", ADMIN_IDS, nextOwners);
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/editMessageText`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId,
                message_id: msgId,
                text: payload.text,
                parse_mode: "HTML",
                reply_markup: payload.reply_markup
              })
            });
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ callback_query_id: cb.id, text: `🗑 مالک ${targetId} حذف شد` })
            });
            return new Response("OK");
          }

          if (cbData.startsWith("del_admin_")) {
            const targetId = Number(cbData.replace("del_admin_", ""));
            const nextAdmins = await removeIdFromList(env, "dynamic_admins", targetId);
            const payload = buildRolePanelPayload("admin", [], nextAdmins);
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/editMessageText`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId,
                message_id: msgId,
                text: payload.text,
                parse_mode: "HTML",
                reply_markup: payload.reply_markup
              })
            });
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ callback_query_id: cb.id, text: `🗑 مدیر ${targetId} حذف شد` })
            });
            return new Response("OK");
          }

          if (cbData.startsWith("page_")) {
            const page = parseInt(cbData.replace("page_", ""), 10);
            let indexStr = await env.VIDEOS.get("media_index");
            let mediaIndex = indexStr ? JSON.parse(indexStr) : [];
            const PAGE_SIZE = 20;
            const start = page * PAGE_SIZE;
            const end = start + PAGE_SIZE;
            const paginatedItems = mediaIndex.slice(start, end);

            const inline_keyboard = paginatedItems.map((i, index) => ([
              { text: `🎬 ${start + index + 1}. ${i.title}`, callback_data: `gl_${i.key}` },
              { text: "🗑 حذف", callback_data: `del_${i.key}` }
            ]));

            const navRow = [];
            if (page > 0) navRow.push({ text: "⬅️ قبلی", callback_data: `page_${page - 1}` });
            if (mediaIndex.length > end) navRow.push({ text: "بعدی ➡️", callback_data: `page_${page + 1}` });
            if (navRow.length > 0) inline_keyboard.push(navRow);

            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/editMessageText`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId,
                message_id: msgId,
                text: `🗂 <b>رسانه‌های ثبت شده (صفحه ${page + 1}):</b>\n\nتعداد کل: ${mediaIndex.length} فایل`,
                parse_mode: "HTML",
                reply_markup: { inline_keyboard }
              })
            });
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ callback_query_id: cb.id }) });
            return new Response("OK");
          }

          if (cbData.startsWith("gl_")) {
            const key = cbData.replace("gl_", "");
            await sendText(chatId, `🔗 <b>لینک اختصاصی رسانه (واسط):</b>\n\n📌 نام کلید: <code>${key}</code>\n📥 لینک دریافت کاربر:\n<code>https://t.me/${ROUTER_BOT_USERNAME}?start=${key}</code>`);
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ callback_query_id: cb.id }) });
          }
          else if (cbData.startsWith("del_")) {
            const key = cbData.replace("del_", "");
            let indexStr = await env.VIDEOS.get("media_index");
            let title = key;
            if (indexStr) {
              let mediaIndex = JSON.parse(indexStr);
              const found = mediaIndex.find(item => item.key === key);
              if (found) title = found.title;
            }
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId,
                text: `⚠️ <b>تاییدیه حذف</b>\n\nآیا از حذف دائمی رسانه «<b>${title}</b>» با کلید <code>${key}</code> کاملاً اطمینان دارید؟`,
                parse_mode: "HTML",
                reply_markup: {
                  inline_keyboard: [
                    [{ text: "✅ بله، کاملاً پاک شود", callback_data: `cd_${key}` }],
                    [{ text: "❌ انصراف", callback_data: `xd_${key}` }]
                  ]
                }
              })
            });
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ callback_query_id: cb.id }) });
          }
          else if (cbData.startsWith("cd_")) {
            const key = cbData.replace("cd_", "");
            await env.VIDEOS.delete(`vid_${key}`);
            let indexStr = await env.VIDEOS.get("media_index");
            if (indexStr) {
              let mediaIndex = JSON.parse(indexStr);
              mediaIndex = mediaIndex.filter(item => item.key !== key);
              await env.VIDEOS.put("media_index", JSON.stringify(mediaIndex));
            }
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/editMessageText`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId, message_id: msgId,
                text: `🗑 ✅ رسانه با کلید <code>${key}</code> پاک شد.`, parse_mode: "HTML"
              })
            });
          }
          else if (cbData.startsWith("xd_")) {
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/deleteMessage`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ chat_id: chatId, message_id: msgId })
            });
          }
          else if (cbData === "tg_status" || cbData === "tg_caption") {
            if (cbData === "tg_status") {
              let st = await env.VIDEOS.get("bot_status") || "on";
              await env.VIDEOS.put("bot_status", st === "on" ? "off" : "on");
            } else if (cbData === "tg_caption") {
              let cap = await env.VIDEOS.get("caption_status") || "off";
              await env.VIDEOS.put("caption_status", cap === "on" ? "off" : "on");
            }
            let st = await env.VIDEOS.get("bot_status") || "on";
            let cap = await env.VIDEOS.get("caption_status") || "off";
            let stText = st === "on" ? "🟢 ربات: روشن" : "🔴 ربات: خاموش";
            let capText = cap === "on" ? "📝 کپشن: 🟢 روشن" : "📝 کپشن: 🔴 خاموش";
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/editMessageReplyMarkup`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId, message_id: msgId,
                reply_markup: {
                  inline_keyboard: [
                    [{ text: stText, callback_data: `tg_status` }, { text: capText, callback_data: `tg_caption` }],
                    [{ text: "✏️ تغییر یوزرنیم ربات", callback_data: `set_username` }]
                  ]
                }
              })
            });
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ callback_query_id: cb.id, text: "تغییرات ذخیره شد" }) });
          }
          else if (cbData.startsWith("skp_")) {
            const fileDataPart = cbData.replace("skp_", "");
            const separatorIndex = fileDataPart.indexOf(":");
            const mediaType = fileDataPart.substring(0, separatorIndex);
            const fileId = fileDataPart.substring(separatorIndex + 1);

            let sessionStr = await env.VIDEOS.get(`session_${chatId}`);
            let session = sessionStr ? JSON.parse(sessionStr) : [];
            session.push({ type: mediaType, file_id: fileId, caption: null });
            await env.VIDEOS.put(`session_${chatId}`, JSON.stringify(session));

            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/editMessageText`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId, message_id: msgId,
                text: `✅ <b>فایل بدون کپشن ذخیره شد.</b>\n\nاگر فایل دیگری ندارید، روی اتمام آپلود کلیک کنید:`,
                parse_mode: "HTML",
                reply_markup: { inline_keyboard: [[{ text: "✅ اتمام آپلود و ثبت نهایی", callback_data: "finish_upload" }]] }
              })
            });
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ callback_query_id: cb.id }) });
          }
          else if (cbData === "finish_upload") {
            let sessionStr = await env.VIDEOS.get(`session_${chatId}`);
            let session = sessionStr ? JSON.parse(sessionStr) : [];

            if (session.length === 0) {
              await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ callback_query_id: cb.id, text: "❌ فایلی برای ثبت یافت نشد!", show_alert: true }) });
              return new Response("OK");
            }

            await sendForceReply(chatId, `📥 تعداد <b>${session.length}</b> فایل آماده ثبت است.\n\n🔑 <b>مرحله ۱:</b> لطفاً یک <b>کلید انگلیسی</b> (حداکثر ۵۰ حرف، بدون فاصله) برای این مجموعه بفرستید (روی همین پیام ریپلای کنید):`);
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ callback_query_id: cb.id }) });
          }
          else if (["set_username", "add_channel", "rem_channel", "block_usr", "unblock_usr"].includes(cbData)) {
            let prompts = {
              "set_username": "✏️ لطفاً <b>یوزرنیم جدید ربات</b> را بدون @ ارسال کنید (روی همین پیام ریپلای کنید):",
              "add_channel": "➕ لطفاً <b>آیدی یا لینک کانال</b> را برای قفل شدن بفرستید (روی همین پیام ریپلای کنید):",
              "rem_channel": "➖ لطفاً <b>آیدی کانالی</b> که می‌خواهید از قفل خارج شود را بفرستید (روی همین پیام ریپلای کنید):",
              "block_usr": "🚫 لطفاً <b>آیدی عددی کاربری</b> که می‌خواهید مسدود شود را بفرستید (روی همین پیام ریپلای کنید):",
              "unblock_usr": "🟢 لطفاً <b>آیدی عددی کاربری</b> که می‌خواهید آزاد شود را بفرستید (روی همین پیام ریپلای کنید):"
            };
            await sendForceReply(chatId, prompts[cbData]);
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ callback_query_id: cb.id }) });
          }
        }
        return new Response("OK");
      }

      // ----------------------------------------------------
      // ۲. پردازش پیام‌های متنی و رسانه
      // ----------------------------------------------------
      const message = update.message;
      if (!message) return new Response("OK");

      chatId = message.chat.id;
      const userId = message.from.id;

      const isOwner = await isOwnerUser(env, userId);
      const isAdmin = await isAdminUser(env, userId);

      const isBlocked = await env.VIDEOS.get(`block_${userId}`);
      if (isBlocked === "true" && !isAdmin) {
        return new Response("OK");
      }

      const text = message.text ? message.text.trim() : "";
      const botStatus = await env.VIDEOS.get("bot_status") || "on";

      if (botStatus === "off" && !isAdmin) {
        await sendText(chatId, "⚠️ ربات در حال حاضر توسط مدیریت موقتاً غیرفعال شده است.");
        return new Response("OK");
      }

      if (text && text.startsWith("/start")) {
        try {
          await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/setMessageReaction`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: chatId, message_id: message.message_id, reaction: [{ type: "emoji", emoji: "🔥" }], is_big: true })
          });
        } catch (e) {}
      }

      if (isAdmin) {

        const MAIN_MENUS = ["📘 راهنما", "⚙️ تنظیمات ربات", "🗂 مدیریت رسانه‌ها", "🔒 مدیریت کانال‌ها", "👥 مدیریت کاربران", "🛡️ تنظیم مدیر", "👑 تنظیم مالک"];
        const isMainMenuCommand = MAIN_MENUS.includes(text) || text === "/list" || text === "راهنما" || text === "❌ لغو عملیات" || (text.startsWith("/start") && text.split(" ").length === 1);

        if (isMainMenuCommand) {
          await env.VIDEOS.delete(`session_${chatId}`);
        }

        if (text === "/cancel" || text === "❌ لغو عملیات") {
          await sendText(chatId, "❌ عملیات لغو شد و فایل‌های موقت پاک شدند.", ADMIN_MAIN_KEYBOARD);
          return new Response("OK");
        }

        if (message.reply_to_message && message.reply_to_message.text) {
          const replyText = message.reply_to_message.text;

          if (replyText.includes("تنظیم به‌عنوان <b>مالک</b>")) {
            if (!isOwner) {
              await sendText(chatId, "⛔ فقط مالک‌ها می‌توانند مالک جدید تعیین کنند.", ADMIN_MAIN_KEYBOARD);
              return new Response("OK");
            }
            const resolved = await resolveUserInput(message);
            if (!resolved.ok) {
              await sendForceReply(chatId, `${resolved.error}\n\nروی همین پیام ریپلای کنید:`);
              return new Response("OK");
            }
            const added = await addIdToList(env, "dynamic_owners", resolved.userId);
            if (!added.ok) {
              await sendForceReply(chatId, "❌ آیدی استخراج‌شده معتبر نیست. مجدد تلاش کنید (روی همین پیام ریپلای کنید):");
              return new Response("OK");
            }
            if (added.already || ADMIN_IDS.includes(Number(resolved.userId))) {
              await sendText(chatId, `ℹ️ کاربر <code>${resolved.userId}</code> (${resolved.label}) هم‌اکنون جزو مالک‌های ربات است.`, ADMIN_MAIN_KEYBOARD);
            } else {
              await sendText(chatId, `👑 ✅ کاربر <code>${resolved.userId}</code> (${resolved.label}) با موفقیت به‌عنوان <b>مالک</b> اضافه شد.`, ADMIN_MAIN_KEYBOARD);
            }
            return new Response("OK");
          }

          if (replyText.includes("تنظیم به‌عنوان <b>مدیر</b>")) {
            if (!isOwner) {
              await sendText(chatId, "⛔ فقط مالک‌ها می‌توانند مدیر جدید تعیین کنند.", ADMIN_MAIN_KEYBOARD);
              return new Response("OK");
            }
            const resolved = await resolveUserInput(message);
            if (!resolved.ok) {
              await sendForceReply(chatId, `${resolved.error}\n\nروی همین پیام ریپلای کنید:`);
              return new Response("OK");
            }
            const added = await addIdToList(env, "dynamic_admins", resolved.userId);
            if (!added.ok) {
              await sendForceReply(chatId, "❌ آیدی استخراج‌شده معتبر نیست. مجدد تلاش کنید (روی همین پیام ریپلای کنید):");
              return new Response("OK");
            }
            if (added.already) {
              await sendText(chatId, `ℹ️ کاربر <code>${resolved.userId}</code> (${resolved.label}) هم‌اکنون جزو مدیرهای ربات است.`, ADMIN_MAIN_KEYBOARD);
            } else {
              await sendText(chatId, `🛡️ ✅ کاربر <code>${resolved.userId}</code> (${resolved.label}) با موفقیت به‌عنوان <b>مدیر</b> اضافه شد.`, ADMIN_MAIN_KEYBOARD);
            }
            return new Response("OK");
          }

          if (replyText.includes("یوزرنیم جدید ربات")) {
            const newBotUsername = text.replace("@", "");
            await env.VIDEOS.put("active_bot_username", newBotUsername);
            await sendText(chatId, `✅ یوزرنیم تغییر یافت.`, ADMIN_MAIN_KEYBOARD);
            return new Response("OK");
          }

          if (replyText.includes("آیدی یا لینک کانال")) {
            const channelId = formatChannelId(text);
            let channelsStr = await env.VIDEOS.get("force_channels");
            let channels = channelsStr ? JSON.parse(channelsStr) : [];
            if (!channels.find(c => c.id === channelId)) {
              let displayLink = text.startsWith("http") ? text : `https://t.me/${text.replace("@", "")}`;
              channels.push({ id: channelId, link: displayLink });
              await env.VIDEOS.put("force_channels", JSON.stringify(channels));
              await sendText(chatId, `✅ اضافه شد.`, ADMIN_MAIN_KEYBOARD);
            }
            return new Response("OK");
          }

          if (replyText.includes("آیدی کانالی که می‌خواهید از قفل خارج شود")) {
            const channelId = formatChannelId(text);
            let channelsStr = await env.VIDEOS.get("force_channels");
            let channels = channelsStr ? JSON.parse(channelsStr) : [];
            channels = channels.filter(c => c.id !== channelId);
            await env.VIDEOS.put("force_channels", JSON.stringify(channels));
            await sendText(chatId, `🗑 حذف شد.`, ADMIN_MAIN_KEYBOARD);
            return new Response("OK");
          }

          if (replyText.includes("می‌خواهید مسدود شود")) {
            await env.VIDEOS.put(`block_${text}`, "true");
            await sendText(chatId, `🚫 مسدود شد.`, ADMIN_MAIN_KEYBOARD);
            return new Response("OK");
          }

          if (replyText.includes("می‌خواهید آزاد شود")) {
            await env.VIDEOS.delete(`block_${text}`);
            await sendText(chatId, `🟢 آزاد شد.`, ADMIN_MAIN_KEYBOARD);
            return new Response("OK");
          }

          if (replyText.includes("لطفاً یک کلید انگلیسی")) {
            const key = text.trim();
            if (!/^[a-zA-Z0-9_-]{1,50}$/.test(key)) {
              await sendForceReply(chatId, `❌ کلید نامعتبر است. مجدد تلاش کنید (روی این پیام ریپلای کنید):`);
              return new Response("OK");
            }
            await sendForceReply(chatId, `✅ کلید تایید شد: <code>${key}</code>\n\n📝 <b>مرحله ۲:</b> حالا نام فارسی دکمه شیشه‌ای را بنویسید (روی همین پیام ریپلای کنید):`);
            return new Response("OK");
          }

          if (replyText.includes("حالا نام فارسی دکمه")) {
            const title = text.trim();

            const keyMatch = replyText.match(/تایید شد:\s*([a-zA-Z0-9_-]+)/);
            if (!keyMatch) {
              await sendText(chatId, "❌ خطا در استخراج کلید. لطفا فرآیند ثبت را مجدد آغاز کنید.", ADMIN_MAIN_KEYBOARD);
              return new Response("OK");
            }
            const key = keyMatch[1];

            let sessionStr = await env.VIDEOS.get(`session_${chatId}`);
            let session = sessionStr ? JSON.parse(sessionStr) : [];

            if (session.length > 0) {
              await env.VIDEOS.put(`vid_${key}`, JSON.stringify(session));

              let indexStr = await env.VIDEOS.get("media_index");
              let mediaIndex = indexStr ? JSON.parse(indexStr) : [];
              mediaIndex = mediaIndex.filter(item => item.key !== key);
              mediaIndex.push({ key: key, title: title });
              await env.VIDEOS.put("media_index", JSON.stringify(mediaIndex));

              await env.VIDEOS.delete(`session_${chatId}`);

              await sendText(chatId, `🎉 <b>ثبت موفق!</b>\n\n🔘 نام: ${title}\n📦 تعداد: ${session.length}\n🔗 <b>لینک اختصاصی (جهت انتشار در کانال):</b>\n<code>https://t.me/${ROUTER_BOT_USERNAME}?start=${key}</code>`, ADMIN_MAIN_KEYBOARD);
            }
            return new Response("OK");
          }

          const replyMarkup = message.reply_to_message.reply_markup;
          if (replyMarkup && replyMarkup.inline_keyboard) {
            const skipButton = replyMarkup.inline_keyboard[0].find(btn => btn.callback_data && btn.callback_data.startsWith("skp_"));
            if (skipButton) {
              const fileDataPart = skipButton.callback_data.replace("skp_", "");
              const separatorIndex = fileDataPart.indexOf(":");
              const mediaType = fileDataPart.substring(0, separatorIndex);
              const fileId = fileDataPart.substring(separatorIndex + 1);

              let sessionStr = await env.VIDEOS.get(`session_${chatId}`);
              let session = sessionStr ? JSON.parse(sessionStr) : [];
              session.push({ type: mediaType, file_id: fileId, caption: text });
              await env.VIDEOS.put(`session_${chatId}`, JSON.stringify(session));

              await sendText(chatId, `✅ <b>فایل با کپشن شما ذخیره شد.</b>\n\nاگر فایل دیگری برای این مجموعه ندارید، روی اتمام آپلود کلیک کنید:`, { inline_keyboard: [[{ text: "✅ اتمام آپلود و ثبت نهایی", callback_data: "finish_upload" }]] });
              return new Response("OK");
            }
          }
        }

        if (text === "راهنما" || text === "/start" || text === "📘 راهنما") {
          const isStartWithParam = text.startsWith("/start") && text.split(" ").length > 1;
          if (!isStartWithParam) {
            await sendText(chatId, `⚙️ <b>پنل مدیریت ربات</b>\n\n📸 برای آپلود، فقط کافیست عکس یا فیلم را بفرستید.`, ADMIN_MAIN_KEYBOARD);
            return new Response("OK");
          }
        }

        if (text === "👑 تنظیم مالک") {
          if (!isOwner) {
            await sendText(chatId, "⛔ دسترسی به بخش تنظیم مالک فقط برای مالک‌های ربات مجاز است.", ADMIN_MAIN_KEYBOARD);
            return new Response("OK");
          }
          const dynOwners = await getIdList(env, "dynamic_owners");
          const payload = buildRolePanelPayload("owner", ADMIN_IDS, dynOwners);
          await sendText(chatId, payload.text, payload.reply_markup);
          return new Response("OK");
        }

        if (text === "🛡️ تنظیم مدیر") {
          if (!isOwner) {
            await sendText(chatId, "⛔ دسترسی به بخش تنظیم مدیر فقط برای مالک‌های ربات مجاز است.", ADMIN_MAIN_KEYBOARD);
            return new Response("OK");
          }
          const dynAdmins = await getIdList(env, "dynamic_admins");
          const payload = buildRolePanelPayload("admin", [], dynAdmins);
          await sendText(chatId, payload.text, payload.reply_markup);
          return new Response("OK");
        }

        if (text === "⚙️ تنظیمات ربات") {
          let st = await env.VIDEOS.get("bot_status") || "on";
          let cap = await env.VIDEOS.get("caption_status") || "off";
          let stText = st === "on" ? "🟢 ربات: روشن" : "🔴 ربات: خاموش";
          let capText = cap === "on" ? "📝 کپشن: 🟢 روشن" : "📝 کپشن: 🔴 خاموش";
          let currentBot = await env.VIDEOS.get("active_bot_username") || "تنظیم نشده";
          await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: chatId, text: `⚙️ <b>تنظیمات کلی سیستم:</b>\n🤖 یوزرنیم فعلی: <code>@${currentBot}</code>`, parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: stText, callback_data: `tg_status` }, { text: capText, callback_data: `tg_caption` }], [{ text: "✏️ تغییر یوزرنیم ربات", callback_data: `set_username` }]] } })
          });
          return new Response("OK");
        }

        if (text === "🗂 مدیریت رسانه‌ها" || text === "/list") {
          let indexStr = await env.VIDEOS.get("media_index");
          let mediaIndex = indexStr ? JSON.parse(indexStr) : [];
          if (mediaIndex.length === 0) {
            await sendText(chatId, "📭 خالی است.", ADMIN_MAIN_KEYBOARD);
            return new Response("OK");
          }
          const PAGE_SIZE = 20;
          const page = 0;
          const start = page * PAGE_SIZE;
          const end = start + PAGE_SIZE;
          const paginatedItems = mediaIndex.slice(start, end);
          const inline_keyboard = paginatedItems.map((i, index) => ([{ text: `🎬 ${start + index + 1}. ${i.title}`, callback_data: `gl_${i.key}` }, { text: "🗑 حذف", callback_data: `del_${i.key}` }]));
          if (mediaIndex.length > PAGE_SIZE) inline_keyboard.push([{ text: "صفحه بعد ➡️", callback_data: `page_1` }]);

          await sendText(chatId, `🗂 <b>رسانه‌های ثبت شده (صفحه ${page + 1}):</b>\n\nتعداد کل: ${mediaIndex.length} فایل`, { inline_keyboard });
          return new Response("OK");
        }

        if (text === "🔒 مدیریت کانال‌ها") {
          let cs = await env.VIDEOS.get("force_channels");
          let channels = cs ? JSON.parse(cs) : [];
          let msg = "📋 <b>لیست کانال‌های جوین اجباری:</b>\n\n" + (channels.length === 0 ? "<i>خالی</i>" : channels.map((c, i) => `${i + 1}. ${c.id}`).join("\n"));
          await sendText(chatId, msg, { inline_keyboard: [[{ text: "➕ افزودن", callback_data: `add_channel` }, { text: "➖ حذف", callback_data: `rem_channel` }]] });
          return new Response("OK");
        }
        if (text === "👥 مدیریت کاربران") {
          await sendText(chatId, `👥 <b>بخش مدیریت کاربران</b>`, { inline_keyboard: [[{ text: "🚫 مسدود کردن", callback_data: `block_usr` }, { text: "🟢 رفع مسدودیت", callback_data: `unblock_usr` }]] });
          return new Response("OK");
        }

        // ---------------------------------------------
        // دریافت فایل جدید از ادمین
        // ---------------------------------------------
        const isVideo = message.video;
        const isDocVideo = message.document && message.document.mime_type && message.document.mime_type.startsWith("video/");
        const isPhoto = message.photo && message.photo.length > 0;

        if (isVideo || isDocVideo || isPhoto) {
          let fileId = isPhoto ? message.photo[message.photo.length - 1].file_id : (isVideo ? message.video.file_id : message.document.file_id);
          let mediaType = isPhoto ? "photo" : "video";
          const captionStatus = await env.VIDEOS.get("caption_status") || "off";

          if (captionStatus === "off") {
            let sessionStr = await env.VIDEOS.get(`session_${chatId}`);
            let session = sessionStr ? JSON.parse(sessionStr) : [];
            session.push({ type: mediaType, file_id: fileId, caption: null });
            await env.VIDEOS.put(`session_${chatId}`, JSON.stringify(session));

            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ chat_id: chatId, text: `📥 <b>فایل ذخیره شد.</b>\nاگر فایل‌های بیشتری دارید بفرستید، در غیر این صورت دکمه زیر را بزنید:`, parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: "✅ اتمام آپلود و ثبت نهایی", callback_data: "finish_upload" }]] } })
            });
          } else {
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId,
                text: `📝 <b>درخواست کپشن اختصاصی</b>\n\nبرای تنظیم کپشنِ این فایل، <b>روی همین پیام ریپلای (Reply) کنید</b> و متن خود را بفرستید.\n\nاگر این فایل کپشن نیاز ندارد، دکمه زیر را بزنید 👇`,
                parse_mode: "HTML",
                reply_to_message_id: message.message_id,
                reply_markup: { inline_keyboard: [[{ text: "🚫 بدون کپشن (رد شدن)", callback_data: `skp_${mediaType}:${fileId}` }]] }
              })
            });
          }
          return new Response("OK");
        }
      }

      // ----------------------------------------------------
      // ۳. بخش کاربران عادی: دریافت فایل
      // ----------------------------------------------------
      if (message.text && message.text.startsWith("/start")) {
        const parts = message.text.split(" ");
        if (parts.length < 2) {
          await sendText(chatId, "سلام! خوش آمدید. برای دریافت فایل‌ها از لینک‌های مخصوص استفاده کنید.");
          return new Response("OK");
        }
        const videoKey = parts[1].trim();
        const storedValue = await env.VIDEOS.get(`vid_${videoKey}`);
        if (storedValue) {
          if (!isAdmin) {
            let channelsStr = await env.VIDEOS.get("force_channels");
            let channels = channelsStr ? JSON.parse(channelsStr) : [];
            if (channels.length > 0) {
              const notJoined = await checkMembership(userId, channels);
              if (notJoined.length > 0) {
                const inline_keyboard = notJoined.map(ch => ([{ text: "عضویت در کانال 📢", url: ch.link }]));
                inline_keyboard.push([{ text: "✅ عضو شدم (دریافت فایل)", url: `https://t.me/${ROUTER_BOT_USERNAME}?start=${videoKey}` }]);
                await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text: "🔒 برای دریافت این فایل، ابتدا در کانال‌های زیر عضو شوید:", parse_mode: "HTML", reply_markup: { inline_keyboard } }) });
                return new Response("OK");
              }
            }
          }
          let mediaList = [];
          if (storedValue.startsWith("[")) {
            mediaList = JSON.parse(storedValue);
          } else if (storedValue.includes("|")) {
            const parsed = storedValue.split("|");
            mediaList.push({ type: parsed[0], file_id: parsed[1], caption: null });
          } else {
            mediaList.push({ type: "video", file_id: storedValue, caption: null });
          }
          const sentMessageIds = [];
          let sendSuccess = false;
          for (const item of mediaList) {
            const apiMethod = item.type === "photo" ? "sendPhoto" : "sendVideo";
            const payloadKey = item.type === "photo" ? "photo" : "video";
            const finalCaption = item.caption ? `${item.caption}\n\n⏳ (این پیام پس از ۱۰ ثانیه حذف می‌شود)` : "⚠️ این فایل فقط ۱۰ ثانیه برای شما نمایش داده شده و سپس پاک خواهد شد!";
            const telegramResponse = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${apiMethod}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chatId, [payloadKey]: item.file_id, caption: finalCaption }) });
            if (telegramResponse.ok) {
              sendSuccess = true;
              const result = await telegramResponse.json();
              sentMessageIds.push(result.result.message_id);
            }
          }
          if (sendSuccess && sentMessageIds.length > 0) {
            ctx.waitUntil(
              (async () => {
                await delay(10000);
                for (const msgId of sentMessageIds) {
                  await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/deleteMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chatId, message_id: msgId }) });
                }
              })()
            );
          }
        } else {
          await sendText(chatId, "متاسفانه این لینک منقضی شده یا اشتباه است. ❌");
        }
      }
    } catch (err) { console.error(err.toString()); }
    return new Response("OK", { status: 200 });
  }
};
