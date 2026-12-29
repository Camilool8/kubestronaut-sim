package exam

// OptionOrder is the order a multiple choice question shows its options in
// during one attempt: element i is the exam.yaml index of the option at place
// i. It is display only. Answers, keys and translations keep exam.yaml's
// indices, so nothing that is stored or graded depends on it.
//
// It is new on every attempt, so that a second try cannot be answered from
// the letters of the first, and derived rather than stored, so that a reload,
// a restart and the review all agree. Without an attempt there is no order.
func OptionOrder(attempt, questionID string, options int) []int {
	if attempt == "" || options < 2 {
		return nil
	}
	order := make([]int, options)
	for i := range order {
		order[i] = i
	}
	s := newDrawStream(attempt, "options/"+questionID)
	for i := options - 1; i > 0; i-- {
		j := s.intn(i + 1)
		order[i], order[j] = order[j], order[i]
	}
	return order
}
