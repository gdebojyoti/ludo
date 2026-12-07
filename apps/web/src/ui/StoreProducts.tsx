import { useEffect, useState } from "react";
import Button from "./Button";
import { storeMessages } from "./messages";
import Notice from "./Notice";
import type { PurchaseReturn } from "./purchaseReturn";
import { buyProduct, fetchProducts, type BuyFailure, type Product } from "./xsolla";

// What the Store sells, from Xsolla's catalog, priced for the Player's country, each with a Buy button, until the
// Store's own screen is built (#87). Payments are in Xsolla's sandbox, so it says to pay with a test card. Above it all,
// how the payment the Player just came back from went, if they did.
export default function StoreProducts({ purchaseReturn }: { purchaseReturn: PurchaseReturn | null }) {
  const [products, setProducts] = useState<Product[] | "loading" | "failed">("loading");
  const [buying, setBuying] = useState<string | null>(null);
  const [failure, setFailure] = useState<BuyFailure | null>(null);

  useEffect(() => {
    let shown = true;
    fetchProducts()
      .then((loaded) => shown && setProducts(loaded))
      .catch(() => shown && setProducts("failed"));
    return () => {
      shown = false;
    };
  }, []);

  const buy = async (sku: string) => {
    setBuying(sku);
    setFailure(null);
    const why = await buyProduct(sku);
    // Unless it failed, the page is going to Xsolla, so the button stays busy until it's gone.
    if (why) {
      setFailure(why);
      setBuying(null);
    }
  };

  const notice = <Notice notice={purchaseReturn ? storeMessages.purchaseReturns[purchaseReturn] : undefined} />;
  if (products === "loading" || products === "failed" || products.length === 0) {
    return (
      <>
        {notice}
        <p className="m-auto text-[15px] text-ludo-on-page-muted">
          {products === "loading" ? storeMessages.loading : storeMessages.unavailable}
        </p>
      </>
    );
  }
  return (
    <div className="flex flex-col gap-3.5">
      {notice}
      <p className="m-0 text-[13px] leading-[1.4] text-ludo-on-page-muted">{storeMessages.sandbox}</p>
      {products.map(({ sku, name, price }) => (
        <section
          key={sku}
          className="flex items-center gap-3.5 rounded-[18px] border border-ludo-row-line bg-ludo-row px-[18px] py-4"
        >
          <h2 className="m-0 min-w-0 flex-1 text-base font-bold">{name}</h2>
          <Button
            variant="accent"
            className="h-11 w-auto flex-none px-5 text-base font-semibold"
            disabled={buying !== null}
            aria-label={storeMessages.buy(name, price)}
            onClick={() => buy(sku)}
          >
            {price}
          </Button>
        </section>
      ))}
      {failure && (
        <p className="m-0 text-center text-[13px] leading-[1.4] text-ludo-on-page-muted" role="alert">
          {storeMessages.failures[failure]}
        </p>
      )}
    </div>
  );
}
