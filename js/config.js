// 只有這裡可能需要改：Render 上線後，如果網址不是 garbage-bot.onrender.com，改 BOT_URL 這一行。
export const CONFIG = {
  BOT_URL: "https://garbage-bot-6fqb.onrender.com",
  WIKI_URL: "https://b1243006.github.io/garbage-wiki/",
  REPO_URL: "https://github.com/b1243006/garbage-game",
  PHOTO: true, // 拍照問大哥；後端的看圖模型不能用時，聊天面板會自己改成請你打字
  OFFLINE_NOTE: "", // BOT_URL 留空時，聊天面板顯示的說明（試玩版用）
};
