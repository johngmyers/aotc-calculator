# Education-credit Optimizing Calculator

This project produces a website presenting a calculator for optimizing the two US education
credits: the American Opportunity Tax Credit (AOTC) and the Lifetime-Learning Credit (LLC).

Students might have non-taxable scholarships which they might want to elect to treat as taxable
and apply to qualified expenses. In some situations this allows the person claiming the credits
to obtain a tax benefit greater than the additional taxes that would then need to be paid by the
student.

This calculator takes the relevant information as input and calculates an optimal (across all returns) solution for
which students should claim which credit and how much of any non-taxable scholarships, applicable
to qualified expenses, each student should elect as taxable.

All data stay within the user's browser.

## Scope

There are several scope limitations, mostly around unusual or high-income student situations. The
most common situations out of scope for this calculator are:

* The person claiming the education credit or their spouse has education expenses
* A student is in a state, other than California, that has an income tax
* A student has Qualified Business Income credits that have not fully phased-in due to low income.

There are additional scope restrictions listed at the top of the calculator.

California tax rules and form references are currently estimates, pending final release by the
Franchise Tax Board. 2027 California tax rules are not known as of the writing of this document.

## Staying within VITA scope

If this calculator is being used by a VITA/TCE (Volunteer Income Tax Assistance/Tax
Counseling for the Elderly) volunteer, they may enable the "Stay within scope for VITA/TCE"
checkbox. That will remove from consideration any scenarios where a student return is
required to file Form 8615 (kiddie tax), though it will consider the scenario of treating
all non-taxable scholarships as non-taxable even if that return is also required to file
Form 8615.

## License

Copyright (C) 2026 John Gardiner Myers.

This program is free software: you can redistribute it and/or modify it under the terms of the
GNU Affero General Public License as published by the Free Software Foundation, either version 3
of the License, or (at your option) any later version. See [LICENSE](LICENSE) for a copy.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without
even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU AGPL
for more details.
