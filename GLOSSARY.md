# Waypoint

A private trip planner: people plan trips by city, compare and book transport and hotels, and share a trip with the
others who are going.

## Language

### People

**Account**:
A login to Waypoint, with the trips and travelers kept under it.
_Avoid_: User, profile, bare "account" for a **Loyalty Account**

**Traveler**:
A person who goes on trips, described by a profile in an **Account**. A Traveler needs no Account of their own.
_Avoid_: Person, passenger, user

**Creator**:
The **Account** a **Trip** belongs to, which alone can change it, share it and accept people.
_Avoid_: Owner (that's whoever runs the site), host, organizer

**Verified Email**:
An **Account**'s email address that has been shown to belong to the person using it.
_Avoid_: Confirmed email

**Preferences**:
What a **Traveler** likes or needs on any trip, as free text on their profile.
_Avoid_: Traveler notes

**PTO Cap**:
The most days off work a **Traveler** wants to use, compared with the weekdays in a **Trip**.
_Avoid_: Bare "cap" (see **Hard Cap**)

### Points

**Program**:
An airline, hotel or credit card scheme that gives points.
_Avoid_: Provider, membership

**Loyalty Account**:
A **Traveler**'s balance, and optionally member number, in one **Program**.
_Avoid_: Bare "account", card

### Trips

**Trip**:
A journey by **Travelers** through **Cities** in order, with exact dates or only a length.
_Avoid_: Plan, itinerary, "trip" for a single **Ride**

**City**:
One visit on a **Trip**'s route, lasting a number of nights. Going to Lisbon at the start and again at the end makes two
Cities.
_Avoid_: Destination, stop, stay

**City Plan**:
A short text on what to do in a **City**, apart from that City's longer notes.
_Avoid_: Bare "plan"

**Place**:
Somewhere to go or eat in a **City**.
_Avoid_: Spot, sight, "place" for an airport or station

**Saved Place**:
An entry from a person's own map app that can be imported as a **Place**.
_Avoid_: Bookmark, favorite

**To-Do**:
A task on a **Trip**'s checklist.
_Avoid_: Item, reminder

### Transport and hotels

**Ride**:
One particular departure of a flight or a train. **Travelers** on the same Ride are traveling together.
_Avoid_: "Flight" when trains count too, trip, segment

**Leg**:
One **Traveler**'s way from home to the first **City**, or from the last City back home.
_Avoid_: Direction, "leg" for a **Ride** in between

**Option**:
A **Ride** being considered for a **Leg**.
_Avoid_: Alternative, candidate

**Locked**:
Said of the one **Option** chosen for a **Leg**, whether or not it has been bought.
_Avoid_: Picked, selected

**Other Ride**:
A **Ride** that isn't on anyone's **Leg**, such as one between two **Cities**. It's part of the **Trip** as soon as it's
added, so it is never **Locked**.
_Avoid_: Transfer, connection

**Hotel Stay**:
One period at one hotel in a **City**, with a price for the whole period.
_Avoid_: Bare "stay", room, reservation

**Booked**:
Said of a **Ride** or **Hotel Stay** that someone has bought, always outside Waypoint. A Booked Ride on a **Leg** is also
the **Locked** one.
_Avoid_: Paid, confirmed, reserved

**Planned**:
Said of a **Ride** or **Hotel Stay** that counts toward the **Trip**'s costs but isn't **Booked** yet.
_Avoid_: Pending, unpaid

**Connection**:
A change of plane or train within one **Ride**.
_Avoid_: Stop, layover

**Target Price**:
What the **Creator** hopes to pay for one flight ticket. A dearer flight is still acceptable.
_Avoid_: Budget

**Hard Cap**:
The most the **Creator** will pay for one flight ticket. A flight above it breaks a rule.
_Avoid_: Bare "cap", budget, highest price

**Cost Share**:
One **Traveler**'s part of a cost: their own ticket, or an even split of a **Hotel Stay**.
_Avoid_: Bare "share"

### Sharing

**Share Link**:
The address a **Creator** gives to others so they can ask to join a **Trip**. It never opens the Trip by itself.
_Avoid_: Bare "link", invite link

**Share Code**:
The random part of a **Share Link** that identifies it. The title before it is only a label.
_Avoid_: Bare "code", share id

**Invitation**:
What a **Share Link** shows before someone is accepted: the **Trip**'s title, dates and **Travelers**' names. It isn't
addressed to anyone in particular.
_Avoid_: "Invitation" for the link itself

**Join Request**:
An **Account**'s request to be let into a **Trip** as one of its **Travelers**, waiting for the **Creator** to accept or
decline it.
_Avoid_: Bare "request", pending member

**Member**:
An **Account** the **Creator** has accepted as one of a **Trip**'s **Travelers**. It can open the Trip only while that
Traveler is on it.
_Avoid_: Guest, viewer, confirmed person, "member" for someone in a **Program**

**Shared Copy**:
The version of a **Trip** that its **Members** see, without **Loyalty Accounts**, **Preferences** or **PTO Caps**.
_Avoid_: Bare "share", shared trip

**Calendar Link**:
A private address where a calendar app reads one **Trip**'s dates, kept up to date. Anyone who has it can read it, and
each **Account** makes its own.
_Avoid_: Bare "link", feed, subscription

### Chat

**Chat Request**:
One message asking the chat to change a **Trip**.
_Avoid_: Bare "request", prompt

**Suggested Change**:
An edit the chat proposes in answer to a **Chat Request**. It changes nothing until the person applies it.
_Avoid_: Edit, action
