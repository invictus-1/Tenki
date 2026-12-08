Shows how closely the forecast models agree, so a blended number comes with its certainty.

**You provide:** a level from 1 to 5, the count of agreeing models, the temperature spread, the rain vote, and the model names with any outlier's offset.

| Level | Word | Default rule |
|---|---|---|
| 5 | Very high | spread within 1°, rain vote unanimous |
| 4 | High | within 2°, at most one model dissents on rain |
| 3 | Medium | within 3°, or a 70/30 rain split |
| 2 | Low | within 5°, or a near-even rain split |
| 1 | Very low | wider than 5° |

- Always print the word and the count; the bar alone is not the message.
- Filled segments are `accent`, empty ones `line`.
- List models as `data-sm` chips. An outlier gets the dashed chip with its offset ("GFS +3°").
- One per forecast view, under the hourly strip; again in day detail for days past 7.
- Do not turn it red when agreement is low. Low agreement is information, not an error.
