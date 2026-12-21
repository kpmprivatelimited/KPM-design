// Match the admin category ID even when a display name changes.
// Artwork is for navigation only. Product photos always come from the catalogue.
(() => {
  "use strict";
  const base = new URL("categories/", document.currentScript.src).href;
  const files = new Map([
    ["a9a2e11f-d3bb-422a-856d-5acc34a0d444", "01-coconut.webp"],
    ["fashion", "02-fashion-clothing.webp"],
    ["electronics", "03-electronics.webp"],
    ["home-kitchen", "04-home-kitchen.webp"],
    ["grocery", "05-grocery-food.webp"],
    ["beauty", "06-beauty-personal-care.webp"],
    ["furniture", "07-furniture-home-decor.webp"],
    ["accessories", "08-accessories.webp"],
    ["sports", "09-sports-fitness.webp"],
    ["baby-kids", "10-baby-kids.webp"],
    ["toys", "11-toys-games.webp"],
    ["books", "12-books-stationery.webp"],
    ["automotive", "13-automotive.webp"],
    ["hardware", "14-hardware-electrical.webp"],
    ["cleaning", "15-home-cleaning.webp"],
    ["jewellery", "16-jewellery.webp"],
    ["wellness", "17-health-wellness.webp"],
    ["pets", "18-pet-supplies.webp"],
    ["garden", "19-garden-outdoor.webp"],
    ["gifts", "20-gifts-festival.webp"],
    ["naturals", "21-kpm-naturals.webp"],
  ]);
  window.KPMCategoryArt = (id) => {
    const file = files.get(id);
    return file ? { small: base + "small/" + file, large: base + file } : null;
  };
})();
