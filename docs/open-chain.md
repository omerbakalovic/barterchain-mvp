# Open chain

An open chain is not a loop. The operator sends the first item, and every
participant **receives before they send**:

1. The operator sends item X to A, who wants X.
2. A checks X, then sends their own item Y to B, who wants Y.
3. B checks Y, then sends Z to C, and so on.

Nobody can be left with nothing after sending, so the fraud fear seen in the
Kleinanzeigen field test does not apply. Only one person has to agree at a
time. If someone keeps their item and never sends, the chain stops there and
the operator has lost one inexpensive item. No participant has lost anything.

## Running a step

1. Before buying the first item, check that several people want it **and** that
   someone wants what those people give. Otherwise the chain stops after one step.
2. Send message 1. No link in it: strangers who send links look like phishing.
3. On a yes, create an "Open-chain step" at `/admin/chains` and send message 2
   with the personal link.
   If the admin page says "Could not save the chain", nothing was stored and
   there is no link to send. Check that the Supabase project is running.
4. Ship with a tracking number. Look for the next person while the parcel is on its way.
5. When it has arrived and is fine, send message 3 with the next address.

Write to a few people a day and adapt every message to the listing. Many
identical messages can look like spam and get the account restricted.

## Messages

**1a. First contact, first step (you own the item)**

> Hallo [Name], du suchst [X] und gibst [Y] ab, richtig?
>
> Ich habe [X] hier und würde es dir zuerst schicken. Erst wenn es bei dir angekommen ist und alles passt, schickst du [Y] weiter, an jemanden, der genau das sucht. Du gehst also nicht in Vorleistung und zahlst nur das Porto für dein eigenes Paket.
>
> Ich probiere damit privat eine Tauschkette aus und verdiene nichts daran. Hättest du Lust?
>
> Viele Grüße
> Omer

**1b. First contact, later steps (the item comes from the previous person)**

> Hallo [Name], du suchst [X] und gibst [Y] ab, richtig?
>
> Ich organisiere privat eine Tauschkette, und darin wird gerade [X] frei. Du würdest es zuerst bekommen. Erst wenn es bei dir angekommen ist und alles passt, schickst du [Y] weiter, an jemanden, der genau das sucht. Du gehst also nicht in Vorleistung und zahlst nur das Porto für dein eigenes Paket.
>
> Ich verdiene nichts daran. Hättest du Lust?
>
> Viele Grüße
> Omer

**2. After a yes**

> Super, das freut mich! Hier siehst du alles auf einen Blick und kannst zusagen: [Link]
>
> Wenn du lieber keine Links öffnest, schreib mir einfach hier „Bin dabei“.
>
> Für den Versand brauche ich dann noch deine Adresse, gern auch eine Packstation. Ich gebe sie nur an die Person weiter, die dir das Paket schickt. Die Sendungsnummer bekommst du von mir.

**3. After the item has arrived**

> Schön, dass [X] angekommen ist! Passt alles?
>
> Dann schick bitte [Y] an:
> [Adresse]
>
> Gib mir kurz die Sendungsnummer, dann sage ich dort Bescheid. Danke, dass du mitmachst!

**4. Reminder, three or four days later**

> Hallo [Name], hast du [Y] schon losschicken können? Die nächste Person wartet schon gespannt darauf. Wenn etwas dazwischengekommen ist, sag mir einfach Bescheid.
