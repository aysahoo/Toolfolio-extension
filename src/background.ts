const DAILY_ALARM = "toolfolio-daily-report";
const SITE_URL = (import.meta.env.VITE_SITE_URL || "https://toolfolio.co").replace(
  /\/+$/,
  "",
);

function openDailyReport(active = true) {
  chrome.tabs.create({ url: `${SITE_URL}/daily`, active });
}

async function ensureDailyAlarm() {
  const existing = await chrome.alarms.get(DAILY_ALARM);
  if (existing) return;

  chrome.alarms.create(DAILY_ALARM, {
    when: getNextMidnightLocal(),
    periodInMinutes: 24 * 60,
  });
}

chrome.action.onClicked.addListener(() => {
  openDailyReport(true);
});

chrome.runtime.onInstalled.addListener((details) => {
  void ensureDailyAlarm();

  if (details.reason === "install") {
    openDailyReport(true);
  }
});

chrome.runtime.onStartup.addListener(() => {
  void ensureDailyAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === DAILY_ALARM) {
    openDailyReport(true);
  }
});

function getNextMidnightLocal(): number {
  const now = new Date();
  const tomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    0,
  );
  return tomorrow.getTime();
}
