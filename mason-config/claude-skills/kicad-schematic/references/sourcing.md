# Checking stock

Use the built-in browser. Both LCSC and JLC load their results with scripts, so plain page fetches come back empty. Batch several parts in one `browser_batch`: navigate, wait 3 seconds, read. If the first page shows a cookie notice, reject what isn't needed.

Write down the date. Stock and prices move, so check again if more than a few days pass before the order.

## JLC assembly

JLC's own stock decides whether it can place a part. LCSC's stock is separate, and a part can be in one and not the other.

`https://jlcpcb.com/parts/componentSearch?searchTxt=C15725` takes an LCSC number, a part number or a description. Read it with:

```js
document.querySelector('main').innerText.replace(/\s+/g,' ').match(/Price (.*?)items? in total/)?.[1].split('Show More').filter(t=>/C\d{3,}/.test(t)).map(t=>t.trim())
```

Each entry has the part number, LCSC number, Basic or Extended, description, maker, stock and price breaks.

- **Match the part number yourself.** The part you searched for is often not first: other makers' equivalents and evaluation boards are listed too.
- An empty answer usually means the page is still loading. Wait and read again, then search by LCSC number, before you call a part unavailable.
- JLC adds a loading fee for each different Extended part, so take a Basic part when it meets the spec. Resistors and common capacitors usually have one.
- Surface mount only. Mason solders the through-hole parts.

## LCSC

`https://www.lcsc.com/search?q=TPS2116DRLR`, then:

```js
[...document.querySelectorAll('tbody tr')].map(r=>r.innerText.replace(/\s+/g,' ')).filter(t=>/C\d{3,}/.test(t)).slice(0,5).map(t=>t.slice(0,320))
```

- Count only rows that say "In Stock". Rows that say "Other Suppliers" ship later and often have large minimums.
- Searching by description, such as `4.7uF 100V X7R 1210`, lists candidates.
- The part's own page, `https://www.lcsc.com/product-detail/C278401.html`, links its datasheet.

## DigiKey

DigiKey answers automated browsing with a bot check. Don't try to get past it. Choose the parts from what you know and from the makers' sites, then give Mason one list to confirm, with a link for each:

`https://www.digikey.com/en/products/result?keywords=43650-0215`

Mark their stock as not checked until he says. If he completes the check in the browser pane himself, read the pages there.

## On-hand stock

There is no stock list in the EDA repo. Ask Mason where his is, or for the values and packages he has. Then design around it: work out the range of values that still meets the spec, pick from what he has, and say what the circuit does with it. For anything he doesn't have, ask which supplier to use.

Being on hand doesn't make a part right. Check its voltage rating, dielectric and tolerance as you would a new one, and ask when he can't tell.

## A mix

Make a source column in the parts table in your report, so each supplier's order can be read off it.

## Nothing fits

If a source doesn't have a part that meets the spec, say what is missing and offer the closest options: another package, two parts in parallel or series, or another supplier. Don't loosen the spec quietly.

## Data for checks

| Need | Where |
| --- | --- |
| Capacitance under DC bias and at small ripple | The maker's page for that exact part: TDK Product Center, Samsung Electro-Mechanics, Murata SimSurfing, KEMET K-SIM. Note the AC test level; small ripple usually gives less capacitance than the standard test |
| Inductor saturation and heating | The part's datasheet. Makers define saturation at different drops (10, 20 or 30%), so say which |
| Land pattern | The part's datasheet, not the supplier's drawing |

Samsung draws its curves as charts, so the page text has no numbers. Open `https://product.samsungsem.com/mlcc/CL21B105KBFNNN.do` (the part number without its last letter), wait 5 seconds, and read the points:

```js
Object.values(Chart.instances).find(c=>c.canvas.id==='myChart3').data.datasets[0].data.filter((p,i)=>i%20===0).map(p=>`${(+p.x).toFixed(1)} V: ${(+p.y).toFixed(1)}%`)
```

`myChart3` is change against DC bias, `myChart2` against temperature, and `myChart5` against the AC test level.
