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
