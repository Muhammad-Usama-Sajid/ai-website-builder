const API = 'http://127.0.0.1:4317';
const ALARM = 'check-board';
const BOARD_URL = chrome.runtime.getURL('panel.html');
const SIDE_PANEL_MENU = 'open-side-panel';
/** Only things that happen on their own are worth a desktop pop-up; your own card moves are not. */
const WORTH_A_POPUP = ['ready', 'attention', 'reminder'];

/** Open the board in a full tab, or bring forward the one already open. */
async function openBoardTab() {
  const [existing] = await chrome.tabs.query({ url: `${BOARD_URL}*` });
  if (existing) {
    await chrome.tabs.update(existing.id, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: BOARD_URL });
  }
}

function setup() {
  chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
  // The toolbar icon opens a full tab; the side panel is one right-click away.
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: SIDE_PANEL_MENU, title: 'Open in side panel', contexts: ['action'] });
  });
}
chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(setup);

chrome.action.onClicked.addListener(() => { openBoardTab(); });
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === SIDE_PANEL_MENU && tab?.windowId !== undefined) chrome.sidePanel.open({ windowId: tab.windowId });
});

async function checkBoard() {
  const { lastNotified } = await chrome.storage.local.get('lastNotified');
  if (!lastNotified) {
    // First run: start from now, so old events do not all pop up at once.
    await chrome.storage.local.set({ lastNotified: new Date().toISOString() });
    return;
  }
  let fresh;
  try {
    const res = await fetch(`${API}/api/notifications?since=${encodeURIComponent(lastNotified)}`);
    if (!res.ok) return;
    fresh = await res.json();
  } catch {
    return; // the local tool is not running
  }
  if (!fresh.length) return;
  await chrome.storage.local.set({ lastNotified: fresh[0].at }); // newest first
  for (const note of fresh.filter((n) => WORTH_A_POPUP.includes(n.kind)).slice(0, 3)) {
    chrome.notifications.create(`note-${note.id}`, {
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: note.title,
      message: note.text,
    });
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) checkBoard();
});
chrome.notifications.onClicked.addListener((id) => {
  chrome.notifications.clear(id);
  openBoardTab();
});
