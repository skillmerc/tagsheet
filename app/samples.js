// The two lists "Try with our stock list" and the cafe Wi-Fi cards load: real, on-topic rows we wrote, so a stranger
// sees full sheets in the first minute. The stock list is 48 rows: two full 24-label A4 sheets. The cafe list is 20 rows,
// one card per room and per table (a cafe prints the same guest network for every table), so the row table is as tall as
// the cards beside it (AppSumo image 3, task 2844).
const ITEMS = [
  ["Canvas tote bag, natural", "A1"], ["Canvas tote bag, black", "A1"], ["Linen tea towel, sage", "A2"], ["Linen tea towel, oat", "A2"],
  ["Stoneware mug, 350 ml", "A3"], ["Stoneware mug, 250 ml", "A3"], ["Enamel camp cup", "A4"], ["Bamboo coaster set of 4", "A4"],
  ["Beeswax candle, tall", "B1"], ["Beeswax candle, short", "B1"], ["Soy candle tin, cedar", "B2"], ["Soy candle tin, fig", "B2"],
  ["Hand soap, rooibos 250 ml", "B3"], ["Hand soap, lemon 250 ml", "B3"], ["Shea hand cream 75 ml", "B4"], ["Lip balm, honey", "B4"],
  ["Notebook A5, dot grid", "C1"], ["Notebook A5, lined", "C1"], ["Notebook A6, plain", "C2"], ["Brass pencil sharpener", "C2"],
  ["Gel pen, black, pack of 3", "C3"], ["Fineliner set of 6", "C3"], ["Washi tape, set of 5", "C4"], ["Kraft gift wrap roll", "C4"],
  ["Cotton napkin set of 4", "D1"], ["Waxed food wrap, medium", "D1"], ["Waxed food wrap, large", "D2"], ["Olive wood spoon", "D2"],
  ["Ceramic serving bowl", "D3"], ["Glass storage jar 1 l", "D3"], ["Glass storage jar 500 ml", "D4"], ["Cork trivet", "D4"],
  ["Wool socks, grey, size 6-8", "E1"], ["Wool socks, grey, size 9-11", "E1"], ["Knitted beanie, rust", "E2"], ["Knitted beanie, navy", "E2"],
  ["Leather key ring", "E3"], ["Card holder, tan", "E3"], ["Canvas pencil case", "E4"], ["Travel sewing kit", "E4"],
  ["Plant mister, brass", "F1"], ["Terracotta pot 12 cm", "F1"], ["Terracotta pot 18 cm", "F2"], ["Jute plant hanger", "F2"],
  ["Seed packet, basil", "F3"], ["Seed packet, coriander", "F3"], ["Garden twine, 50 m", "F4"], ["Pruning snips", "F4"],
];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const STOCK_LIST = [["SKU", "Product", "Shelf", "Link"]].concat(ITEMS.map(([name, shelf], i) => {
  const sku = String(1040 + i * 7).padStart(6, "0");
  return [sku, name, shelf, `https://skillmerc.com/?sku=${sku}&item=${slug(name)}`];
}));
export const CAFE_WIFI = [
  ["Network", "Password", "Security", "Room"],
  ["Bean There Guest", "flat-white;2024", "WPA", "Front counter"],
  ["Bean There Guest", "flat-white;2024", "WPA", "Window bar"],
  ["Bean There Garden", "oat\"milk:7", "WPA", "Garden door"],
  ["Bean There Upstairs", "cortado,cortado", "WPA", "Upstairs lounge"],
  ["Bean There Upstairs", "cortado,cortado", "WPA", "Meeting room"],
  ["Bean There Staff", "back\\office 9", "WPA", "Kitchen"],
].concat([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ["Bean There Guest", "flat-white;2024", "WPA", `Table ${n}`]),
  [1, 2, 3, 4].map((n) => ["Bean There Garden", "oat\"milk:7", "WPA", `Garden table ${n}`]));
/** A grid as tab-separated text, the same as pasting from a spreadsheet. */
export const asTsv = (grid) => grid.map((r) => r.join("\t")).join("\n");
