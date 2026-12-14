chrome.action.onClicked.addListener(tab=>{
  // Only the tab ID crosses the extension URL boundary.
  chrome.tabs.create({url:chrome.runtime.getURL('index.html#tab-'+tab.id)});
});
