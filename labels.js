// Starting labels: what an entry is, and the words that give it away. You can change all of this in the app.
// A category is preset only where it is obvious. The rest you choose in the Group step.
(function (root) {
  const label = (name, words, category = '') => ({ name, words: words.split(', ').filter(Boolean), category });
  const DEFAULT_LABELS = [
    label('Train', 'railway, irctc, indian r'),
    label('Bus', 'msrtc, redbus, upsrtc, bus'),
    label('Metro', 'metro, delhi me'),
    label('Cab', 'uber, ub, ola, rapido, roppen, auto', 'Uber/OLA'),
    label('Fuel', 'petrol, fuel, filli, filling, hpcl, bpcl, indianoil', 'Petrol'),
    label('Flight', 'air india, indigo, akasa, spicejet'),
    label('Stay', 'hostel, agoda, oyo, hote'),
    label('Travel booking', 'makemytrip, goibibo, cleartrip'),
    label('Food', 'cafe, restaura, bhojnal, food, zomato, swiggy, burger, domino, pizza, veg treat, wadewale, pedha, idali, idli, chole, chai, tea, juice, sweet, nasta, lunch, dinn, dinner, breakfast, dhaba, bakery, canteen, culinary, bite, balluchi'),
    label('Groceries', 'vegetables, kirana, blinkit, zepto, bigbasket, dmart'),
    label('Shopping', 'amazon, flipkart, myntra, zudio, westside, decathlon, variety stores'),
    label('Phone and internet', 'airtel, jio', 'Bills'),
    label('Subscriptions', 'jiosaavn, google play, netflix, spotify, youtube, hotstar, prim'),
    label('Health', 'pharmacy, medical, medicine, hospital, clinic'),
    label('Cash', 'atm cash, atm wdl'),
    label('UPI Lite', 'upi lite', 'UPI Lite'),
    label('Small payments', '', 'Unaccounted'),
  ];
  if (typeof module !== 'undefined') module.exports = DEFAULT_LABELS; else root.DEFAULT_LABELS = DEFAULT_LABELS;
})(this);
