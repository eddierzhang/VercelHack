// Plain-language help for each chain assumption: what the number stands for, and which way
// to drag it. Shown beside the sliders. The chains themselves (chains.json) are not changed.

export type AssumptionHelp = { does: string; left: string; right: string };

const HELP: Record<string, Record<string, AssumptionHelp>> = {
  price_cut: {
    matchShare: {
      does: "How much of the competitor's price cut you choose to match on new deals. This is your decision, not a guess.",
      left: "hold your price, so new seats keep paying full price",
      right: "match more of the cut, so each new seat brings in less and runway is shorter",
    },
    growthPerTenPctCut: {
      does: "How much monthly growth you lose for every 10% the competitor takes off its price, because some buyers choose them on price.",
      left: "buyers are less price-sensitive, so you lose fewer deals",
      right: "buyers are more price-sensitive, so growth slows more and runway is shorter",
    },
  },
  feature_launch: {
    growthHit: {
      does: "How much slower you grow each month while the competitor's launch costs you deals you would otherwise have won.",
      left: "you lose more deals, so growth slows more and runway is shorter",
      right: "the launch barely changes who buys from you",
    },
    churnHit: {
      does: "How many more of your existing customers leave each month because they try the competitor's new feature.",
      left: "no existing customers leave over it",
      right: "more customers leave each month, so runway is shorter",
    },
    months: {
      does: "How long the slower growth and higher churn last before your own response closes the gap.",
      left: "you respond quickly and the damage ends sooner",
      right: "the damage lasts longer, so runway is shorter",
    },
  },
  funding: {
    growthHit: {
      does: "How much slower you grow each month once the competitor spends its new money on sales and marketing.",
      left: "their spending takes more deals from you, so runway is shorter",
      right: "their round makes little difference to your deals",
    },
    startMonth: {
      does: "How many months pass before their new sales hires are working and you start to feel it.",
      left: "the pressure starts sooner, so runway is shorter",
      right: "the pressure starts later",
    },
  },
  model_price_drop: {
    inferenceCut: {
      does: "How much cheaper the AI models you pay for become. A bigger cut lowers your costs.",
      left: "a smaller saving on your model bill",
      right: "a bigger saving on your model bill",
    },
    passThrough: {
      does: "How much of that saving you have to give back to customers as lower prices, because competitors lower theirs.",
      left: "you keep the saving, so margin improves and runway is longer",
      right: "you hand the saving to customers, so revenue falls",
    },
  },
  frontier_lab: {
    growthHit: {
      does: "How much slower you grow each month while buyers wait to see whether the lab's bundled version is good enough.",
      left: "more buyers hold off, so growth slows more and runway is shorter",
      right: "few buyers hold off",
    },
    churnHit: {
      does: "How many more of your existing customers leave each month for the bundled version.",
      left: "fewer customers switch",
      right: "more customers switch each month, so runway is shorter",
    },
    months: {
      does: "How long the drop in demand lasts before the market settles.",
      left: "the shock passes sooner",
      right: "the shock lasts longer, so runway is shorter",
    },
  },
};

export function assumptionHelp(trigger: string, name: string): AssumptionHelp | null {
  return HELP[trigger]?.[name] ?? null;
}
