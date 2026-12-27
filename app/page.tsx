import { TelegramLaunch } from "./telegram-launch";

export default function Home() {
  const username = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? "sobrane_bot").trim();
  const telegramUrl = /^[a-z0-9_]{2,29}bot$/i.test(username)
    ? `https://t.me/${username}?startapp`
    : null;

  return <TelegramLaunch telegramUrl={telegramUrl} />;
}
