import { Platform } from 'react-native';

/**
 * Whether Premium can be bought in this app (PAY-11).
 *
 * Apple's App Review does not allow digital features to be sold through another payment system,
 * or buttons and links that lead to one. Premium is paid with Razorpay, so the iPhone app sells
 * nothing: it shows a person's Premium status, allowances and receipts, but no prices, no buy
 * buttons and no links out. Android keeps Razorpay checkout. Premium bought anywhere works on
 * every device, because the server decides access.
 */
export const CAN_BUY_IN_APP = Platform.OS !== 'ios';

/** What the iPhone app says where other devices offer Premium. No link, no prices (PAY-11). */
export const NOT_SOLD_IN_APP = 'Premium is not sold in the iPhone app.';
