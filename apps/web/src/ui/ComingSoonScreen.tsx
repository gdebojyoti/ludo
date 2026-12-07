import { tabMessages } from "./messages";
import type { Tab } from "./NavBar";
import type { PurchaseReturn } from "./purchaseReturn";
import StoreProducts from "./StoreProducts";
import TabScreen from "./TabScreen";
import { xsollaProjectId } from "./xsolla";

interface Props {
  tab: Exclude<Tab, "play">;
  /** How the payment the Player just came back from went, if they did. */
  purchaseReturn: PurchaseReturn | null;
  onBack: () => void;
}

// A tab whose screen isn't built yet. The Store's shows what Xsolla sells, if Ludo has a project there.
export default function ComingSoonScreen({ tab, purchaseReturn, onBack }: Props) {
  return (
    <TabScreen title={tabMessages.tabs[tab]} onBack={onBack}>
      {tab === "store" && xsollaProjectId
        ? <StoreProducts purchaseReturn={purchaseReturn} />
        : <p className="m-auto text-[15px] text-ludo-on-page-muted">{tabMessages.comingSoon}</p>}
    </TabScreen>
  );
}
