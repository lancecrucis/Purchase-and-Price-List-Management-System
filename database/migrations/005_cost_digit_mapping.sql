CREATE TABLE cost_digit_mapping (
  digit SMALLINT PRIMARY KEY CHECK (digit BETWEEN 0 AND 9),
  letter CHAR(1) NOT NULL UNIQUE CHECK (letter ~ '^[A-Z]$')
);

INSERT INTO cost_digit_mapping (digit, letter) VALUES
  (0, 'E'), (1, 'L'), (2, 'T'), (3, 'B'), (4, 'H'),
  (5, 'P'), (6, 'X'), (7, 'Y'), (8, 'K'), (9, 'R');
