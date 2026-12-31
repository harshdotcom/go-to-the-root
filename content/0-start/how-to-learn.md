---
title: "How to use the map"
lead: Reading feels like learning, and most of it is gone in a week. Drawing the map from memory feels harder, and it is the part that stays.
docs: "Retrieval Practice Produces More Learning than Elaborative Studying with Concept Mapping (Karpicke and Blunt, Science 2011) | https://pubmed.ncbi.nlm.nih.gov/21252317/; The Magical Mystery Four: How is Working Memory Capacity Limited, and Why? (Cowan 2010) | https://pmc.ncbi.nlm.nih.gov/articles/PMC2864034/"
---
## How the map is built

```scene w=640 h=210 alt="A branch splits into three limbs, one limb into four lessons, one lesson into four twigs." cap="One branch, three limbs, four lessons on a limb, three or four twigs in a lesson."
const b=box(14,82,96,44,'State',{fill:'y',size:18}); const L=['Why a database','Ask well','Stay correct']; L.forEach((t,i)=>{const y=34+i*70; path(`M110 104C128 104 124 ${y} 140 ${y}`); text(146,y+5,t,{anchor:'start',size:15})}); const K=['SQL','Index','Plan','N + 1']; K.forEach((t,i)=>{const y=38+i*44; path(`M250 104C272 104 266 ${y} 284 ${y}`); text(290,y+5,t,{anchor:'start',size:15})}); line(212,104,250,104); const T=['a sorted copy','a B-tree','left first','the price']; T.forEach((t,i)=>{const y=40+i*30; path(`M344 82C380 82 372 ${y} 396 ${y}`); text(402,y+5,t,{anchor:'start',size:14,c:'soft'})}); person(590,196,{who:'om',look:'l',pose:'point',mood:'happy'}); text(120,196,'branch',{c:'dim',size:13}); text(186,196,'limb',{c:'dim',size:13}); text(310,196,'lesson',{c:'dim',size:13}); text(446,196,'twigs',{c:'dim',size:13})
```

The branch has a colour, and the colour stays with you in its lessons. Walk round the map and they change like a rainbow: from yellow to purple is the Go language, from blue to olive green is the backend. The numbers are small on purpose: young adults hold about three to five new things in mind at once, so after the first fork no fork has more than four ways.

## A lesson, step by step

1. **Look at the small map** at the top. One picture, one word, three or four twigs. Do not learn it yet.
2. **Read why it exists.** The brown box goes down to the basic fact. If you remember only one part of a lesson, take this one.
3. **Type the code.** One block in each Go lesson has the button "Type it here". Your fingers notice things that your eyes skip.
4. **Predict before you look.** A wrong guess is worth more than a quick look, because you will remember the surprise.
5. **Draw it again.** At the end the twigs are covered. Take paper, write the word in the middle, draw the branches, say what belongs to each. Then uncover, and be honest: "I had it" or "Not yet".

## Why drawing from memory

In an experiment published in Science, students studied a science text. Some made a concept map with the text in front of them. Others put it away and wrote down what they could remember. On the later test the second group did better, even when the test itself was to draw a concept map.

So a map that you only look at is decoration. A map that you **draw from memory** is practice. That is why this course covers its words again and again: in each lesson, on each [branch page](branch-1.html), on [the map](map.html) and in the [review](review.html).

## A rhythm that works

| When | What |
| --- | --- |
| Each day | One or two lessons, and the review first |
| After a limb of four | Draw the limb from memory, all four pictures |
| After a branch | Open its page, press "Cover the words", and walk through it aloud |
| Now and then | Choose one of the [seven facts](@seven-roots) and name five lessons that grow from it |

Your progress is kept in this browser only. Nothing is sent anywhere, and another device starts empty.

If a lesson does not open up, look at its connections at the end. Often the missing piece hangs on another branch.
