# Phone studio

The phone seller home has five main actions. Open **Ask AI** to talk or type, **Sell product** to start with a photo, **My orders** for orders and enquiries, **My products** to manage listings or **My earnings** to check delivered sales. The other seller tools are under **More studio tools**. The web layout changes below 768 CSS pixels. The desktop catalog keeps its existing form.

## Try the conversation

1. Follow [local setup](setup.md) and sign in as an artisan. Use a narrow browser window to test the phone layout.
2. Choose **Ask AI** and select English or Telugu. Try these messages in order.

   - Kalamkari saree
   - Cotton and natural dyes
   - Hand painted in Machilipatnam
   - stock 3 material 500 labour 300 packing 100 other 0
   - Price 1350, profit entha?
   - నా ఆర్డర్లు ఎన్ని?

3. The example adds ₹500, ₹300 and ₹100 to get ₹900 per item. A 20% markup gives ₹1,080. At ₹1,350 the amount left before fees is ₹450. Missing costs can change the estimate.
4. Tap **Edit draft** on phone web or **Review details** in the Expo app. Confirm the stock, costs, title and selling price. Zero stock is allowed. In the browser, tap a photo to make it the cover. Use the detailed review for enhancement, translations and the pricing breakdown.
5. Submit for review when ready. The admin must approve and publish before buyers can see a new product. Asking a question or preparing a draft never publishes anything.

## Voice and AI

- Voice takes turns. Tap the mic, finish a sentence and wait for the spoken reply. Listening restarts after playback. Tap stop to pause. There is no simultaneous audio stream. Speech recognition and synthesis depend on the device, permissions and installed voices. Device or browser speech services may use a network connection.
- Guided chat uses the FastAPI backend. It understands simple answers, labelled costs, stock, skip, price and order questions in English and Telugu. It can run with no model key in development. Use the editable fields for corrections. Guided chat needs a connection to the backend. Offline web drafts use the existing local queue with a single cover.
- For free-form chat set GEMINI_API_KEY on the backend and, if needed, set GEMINI_MODEL to a model available to your account. Restart FastAPI. Enable **Use Gemini** inside the conversation. This shares the current message, recent conversation, draft and attached cover with the model. Account totals are read from seller records and those answers are omitted from later model history. The catalog generation button uses the existing independent catalog and market services. Check their configuration before sending sensitive data.
- Use localhost or HTTPS for phone web microphone access. In the mobile project set EXPO_PUBLIC_API_URL to the reachable base URL of this updated API. Keep private credentials on the backend. Rebuild the native app with speech recognition support. Expo Go may support only typed chat. See [mobile setup](../mobile/README.md).

## Scope and limits

| Feature | Phone web | Expo app |
| --- | --- | --- |
| Voice and typed assistant | Yes | Yes |
| Seller home and earnings | Yes | Yes |
| Online catalog gallery | Cover plus up to three additional photos | Cover plus up to three additional photos |
| Photo similarity search | Current published results only | Not included |
| Compact listing review | Yes | Existing native review with editable stock |

Photo search compares colour and edge patterns locally. The search image stays in the browser. Photos blocked by cross-origin restrictions are skipped. Visual similarity does not establish product identity. The gallery loads extra JPEGs on the detail request to keep list responses smaller.

Open orders include confirmed, processing and shipped orders. Sales are the value of delivered orders to date, excluding refunds. These totals are separate from bank payouts. The estimate uses current listing costs before fees. It is withheld if a delivered listing has no recorded cost. The shared dashboard and CSV use the same delivered-sales rule.

The phone web examples in the preview folder use test accounts and a local database. The demo screenshots show guided mode. No API key or sample login is bundled.
