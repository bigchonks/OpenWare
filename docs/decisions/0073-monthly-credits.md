# D73: Monthly credits for AI features

Status: accepted. Replaces the daily limits of [D72](0072-an-assistant-that-works-in-the-apps.md).

## Context

The assistant had two limits the owner set in US dollars a day, one for each person and one for everyone. The paid Openware plan will raise what a person can use, and other AI features will come. A limit for each feature would grow into a list of settings, and a person could not see what they had left.

## Options considered

- **A fixed price for each request.** Easy to explain, but a request that reads a long document costs the platform many times more than a question.
- **Credits charged by what the model cost.** Fair across short and long requests and across features. A person cannot know the price of a request before it runs.
- **A limit for each feature.** No shared pool, and each new feature needs settings of its own.

## Decision

- **One pool.** Each account gets credits every month. Every AI feature uses them, and the assistant is the first.
- **What a credit is.** A tenth of a US cent of what the model costs the platform, worked out from each answer's tokens and the prices the owner enters. Parts of a credit count.
- **How many.** The owner page has two numbers: credits a month on the Free plan (500 at first) and on the Openware plan (3,000 at first). A change applies to the running month at once.
- **When they renew.** Every month on the day of the month the account was made, at midnight UTC, or on the last day of a shorter month. Credits left over are not carried over.
- **What the person sees.** The credits left and the day new ones come on the Account page, and the share left as a ring around the person's initials, on the website and in the Openware app, with the numbers in its tooltip. With none left, the message field says when they return.
- **No other spending limit.** The two daily limits in US dollars are gone.

## Consequences

- A new AI feature holds the most it can cost before it runs and settles after, and needs no setting of its own.
- The answer that uses the last credit is finished, so an account can go past its credits by one answer. The next request is refused. Requests sent together share what is left.
- What the platform can spend in a month is the number of accounts times their credits. Nothing stops spending as a whole, except switching the assistant off.
- There is no way to buy the Openware plan yet. The number for it is ready.
