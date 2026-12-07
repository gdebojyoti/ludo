# Payments go through a swappable gateway, Xsolla first

Coin packs and the Supporter pack were to be bought through Razorpay (#78), but Razorpay's approval is stuck, so they're bought through Xsolla for now, and Razorpay may be added later if it approves. The server knows only one payment gateway interface: starting a purchase for an Account and a pack, and checking a confirmation that one was paid. Each gateway is one module behind it. Which one starts new purchases is a setting read when the server starts, so switching is a redeploy. Nothing else on the server, such as the ledger, the Coin packs in the economy config, or the Store screen, knows which gateway it is.

## Consequences

- Every gateway's confirmation webhooks stay on, whichever starts new purchases: a purchase started on one can be confirmed, refunded or charged back after a switch.
- A payment is recorded in the ledger with its gateway's name as well as the gateway's own payment ID, and Coins are credited once for each pair.
- Coins are credited only for a confirmation the server has checked, such as Xsolla's signed webhook. The address Xsolla sends the Player back to, with `status=done`, is only used to say the Coins are on their way.
- A pack's price lives in two places, its INR price for Razorpay in the economy config and its Xsolla SKU's prices in Xsolla's dashboard, which have to be kept in step.
- Xsolla sells as the merchant of record, so it handles tax on each sale, and takes a bigger share than Razorpay would.
- The web app has one small piece per gateway, for opening its checkout: Xsolla's sends the Player to its payment UI, and Razorpay's opens Checkout over the page.

## Considered Options

- **Wait for Razorpay:** no payments at all until it approves, which may be never.
- **Replace Razorpay with Xsolla outright:** simpler, but Razorpay's lower fees are worth coming back to, and the code to switch back would have to be rebuilt.
- **Both at once, chosen per Player (for example by country):** more than Ludo needs while only one is approved.
