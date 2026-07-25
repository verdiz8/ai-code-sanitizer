/**
 * Test fixture: AI-generated React code with known issues.
 *
 * This file simulates AI-generated JSX with common mistakes
 * that the sanitizer should flag.
 */

// BAD: dangerouslySetInnerHTML without sanitization
function UserComment({ text }) {
  return <div dangerouslySetInnerHTML={{ __html: text }} />;
}

// BAD: Missing key in list render
function TodoList({ items }) {
  return (
    <ul>
      {items.map(item => (
        <li>{item.text}</li>
      ))}
    </ul>
  );
}

// BAD: useEffect without dependency array (runs every render)
function Logger({ value }) {
  React.useEffect(() => {
    console.log('Value changed:', value);
  }); // missing dep array

  return <div>{value}</div>;
}

// BAD: Direct DOM mutation in React
function ClickTracker() {
  const handleClick = () => {
    const el = document.getElementById('tracker');
    if (el) el.style.color = 'red'; // Direct DOM mutation in React!
  };

  return <button id="tracker" onClick={handleClick}>Click</button>;
}

// BAD: setState in render body (infinite loop)
function BrokenCounter() {
  const [count, setCount] = React.useState(0);
  setCount(count + 1); // Called in render — infinite loop!
  return <div>{count}</div>;
}
