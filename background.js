chrome.action.onClicked.addListener(async (tab) => {
  try {
    if (!tab?.id) return;

    // まず「再初期化」のメッセージを送る（既に読み込まれていればこれでOK）
    await chrome.tabs.sendMessage(tab.id, { type: "OBNIZ_EXT_REINIT" });
  } catch {
    // contentが居なければ注入して起動
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: false },
      files: ["vendor/obniz.js", "content.js"]
    });
  }
});
