// 每一關「今天的狀況」。只改怎麼玩（計分、時間、垃圾在哪），不碰丟哪裡——分類答案還是只讀題庫。
export const QUICK_SECONDS = 4;
export const BONUS_POINTS = 200;
export const CREEP_SPEED = 0.34;   // 「車不停」那一關垃圾車往前開的速度（公尺／秒）

export const TWISTS = {
  "drink-party": { id: "combo2", icon: "🔥", name: "連擊加倍", rule: "連續丟對的加分是平常的兩倍，別斷掉。" },
  "after-typhoon": { id: "scatter", icon: "🌀", name: "風吹滿地", rule: "颱風把垃圾吹得到處都是，先走過去撿起來，再拿去丟。", extra: 25 },
  "new-year-cleaning": { id: "bonus", icon: "🧧", name: "紅包題", rule: `有三樣東西貼著紅包，丟對多拿 ${BONUS_POINTS} 分。` },
  "finals-week": { id: "quick", icon: "⚡", name: "快手加分", rule: `東西到手 ${QUICK_SECONDS} 秒內丟對，多拿 50 分。` },
  "hotpot-night": { id: "strikes", icon: "⚠️", name: "三次機會", rule: "大哥趕時間：丟錯第三次，垃圾車就直接開走。" },
  "moving-out": { id: "moving", icon: "🚚", name: "車不停", rule: "今天垃圾車不停下來，只會慢慢往前開，跟著它邊走邊丟。" },
};
export const twistFor = (levelId) => TWISTS[levelId] || null;
