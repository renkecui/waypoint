# Each traveler has their own entry for a ride there or back

When travelers take the same flight or train there or back, we store one entry per traveler instead of one entry with a
list of people, so that prices, points and bookings stay each person's own. The site finds entries for the same departure
and shows and edits them as one.

## Consequences

- Duplicate-looking entries in a trip are intended. Don't merge them.
- Rides in between are the exception: one entry lists the travelers it's for.
